"""Admin driver-document register, export and audited document access."""

from __future__ import annotations

import csv

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from operations.admin_module_permissions import HasAdminModule
from security.services.audit_service import log_from_request
from taxi.drivers.models import DriverDocument
from taxi.drivers.services.document_register_service import (
    admin_can_verify_documents,
    apply_register_filters,
    build_driver_document_profile,
    build_register_payload,
    driver_visible_to_admin,
    scoped_driver_queryset,
)
from taxi.drivers.views import get_driver_profile_by_any_id
from deliveries.models import DriverDeliverySettings


class AdminDriverDocumentRegisterView(APIView):
    """GET /admin/documents/register/ — every eligible registered driver."""

    permission_classes = [IsAuthenticated, HasAdminModule]
    admin_module = "drivers"

    def get(self, request):
        payload = build_register_payload(request.user, request, request.query_params)
        return Response(payload, status=status.HTTP_200_OK)


class AdminDriverDocumentRegisterExportView(APIView):
    """GET /admin/documents/register/export/ — CSV for authorized reviewers."""

    permission_classes = [IsAuthenticated, HasAdminModule]
    admin_module = "drivers"

    def get(self, request):
        if not admin_can_verify_documents(request.user):
            return Response(
                {"error": "Export is restricted to authorized document reviewers."},
                status=status.HTTP_403_FORBIDDEN,
            )

        payload = build_register_payload(
            request.user,
            request,
            {**request.query_params.dict(), "page": 1, "page_size": 200},
        )
        # Rebuild full filtered set for export without pagination truncation.
        from taxi.drivers.services.document_register_service import (
            build_driver_register_row,
            _courier_settings_map,
        )

        profiles = list(scoped_driver_queryset(request.user))
        settings_map = _courier_settings_map([profile.user_id for profile in profiles])
        rows = [
            build_driver_register_row(
                profile,
                request=request,
                settings=settings_map.get(profile.user_id),
                include_files=False,
            )
            for profile in profiles
        ]
        rows = apply_register_filters(rows, request.query_params)

        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = (
            'attachment; filename="yala-driver-documents.csv"'
        )
        writer = csv.writer(response)
        writer.writerow(
            [
                "Identification number",
                "Full name",
                "Phone number",
                "Working city",
                "Vehicle category",
                "Required documents",
                "Uploaded documents",
                "Verification status",
                "Expiration status",
                "Last updated",
            ]
        )
        for row in rows:
            writer.writerow(
                [
                    row["identification_number"],
                    row["full_name"],
                    row["phone_number"],
                    row["city"],
                    row["vehicle_category"],
                    row["required_documents"],
                    row["uploaded_documents"],
                    row["verification_status"],
                    row["expiration_status"],
                    row["last_updated"] or "",
                ]
            )

        log_from_request(
            request,
            action="admin_action",
            entity_type="document",
            entity_id="register",
            summary="Driver document register exported",
            details={"row_count": len(rows), "scope": payload.get("scope")},
        )
        return response


class AdminDriverDocumentProfileView(APIView):
    """GET /admin/documents/driver/<id>/profile/ — required slots + uploaded files."""

    permission_classes = [IsAuthenticated, HasAdminModule]
    admin_module = "drivers"

    def get(self, request, driver_id):
        profile = get_driver_profile_by_any_id(driver_id)
        if profile is None:
            return Response({"error": "Driver not found."}, status=status.HTTP_404_NOT_FOUND)
        if not driver_visible_to_admin(request.user, profile):
            return Response(
                {"error": "You are not authorized to view this driver's documents."},
                status=status.HTTP_403_FORBIDDEN,
            )
        settings = DriverDeliverySettings.objects.filter(driver_id=profile.user_id).first()
        payload = build_driver_document_profile(profile, request, settings=settings)
        log_from_request(
            request,
            action="verification_event",
            entity_type="driver",
            entity_id=profile.id,
            summary=f"Driver document profile viewed: {payload['driver']['full_name']}",
            details={"driver_id": profile.id, "user_id": profile.user_id},
        )
        return Response(payload, status=status.HTTP_200_OK)


class AdminDocumentAccessLogView(APIView):
    """POST /admin/documents/<id>/access/ — audit preview or download."""

    permission_classes = [IsAuthenticated, HasAdminModule]
    admin_module = "drivers"

    def post(self, request, document_id):
        document = get_object_or_404(
            DriverDocument.objects.select_related("driver__user", "driver__user__city"),
            id=document_id,
        )
        if not driver_visible_to_admin(request.user, document.driver):
            return Response(
                {"error": "You are not authorized to access this document."},
                status=status.HTTP_403_FORBIDDEN,
            )
        action = str(request.data.get("action") or "view").strip().lower()
        if action not in {"view", "download"}:
            return Response(
                {"error": "Action must be view or download."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if action == "download" and not admin_can_verify_documents(request.user):
            return Response(
                {"error": "Download is restricted to authorized document reviewers."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not document.file:
            return Response(
                {"error": "No uploaded file is available for this document."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from taxi.media_security import protected_media_url

        signed = protected_media_url(request, document.file)
        file_endpoint = request.build_absolute_uri(
            reverse("admin-document-file", kwargs={"document_id": document.id})
        )
        if action == "download":
            file_endpoint = f"{file_endpoint}?download=1"
        log_from_request(
            request,
            action="verification_event",
            entity_type="document",
            entity_id=document.id,
            summary=f"Document {action}: {document.document_type}",
            details={
                "driver_id": document.driver_id,
                "document_type": document.document_type,
                "access_action": action,
            },
        )
        return Response(
            {
                "document_id": document.id,
                "action": action,
                "file_url": signed,
                "file_endpoint": file_endpoint,
                "expires_in_seconds": 3600,
            },
            status=status.HTTP_200_OK,
        )


class AdminDocumentFileView(APIView):
    """GET /admin/documents/<id>/file/ — authenticated document bytes for preview."""

    permission_classes = [IsAuthenticated, HasAdminModule]
    admin_module = "drivers"

    def get(self, request, document_id):
        document = get_object_or_404(
            DriverDocument.objects.select_related("driver__user", "driver__user__city"),
            id=document_id,
        )
        if not driver_visible_to_admin(request.user, document.driver):
            return Response(
                {"error": "You are not authorized to access this document."},
                status=status.HTTP_403_FORBIDDEN,
            )
        download = str(request.query_params.get("download") or "").strip().lower() in {
            "1",
            "true",
            "yes",
        }
        if download and not admin_can_verify_documents(request.user):
            return Response(
                {"error": "Download is restricted to authorized document reviewers."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not document.file:
            return Response(
                {"error": "No uploaded file is available for this document."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from taxi.media_security import serve_stored_document

        log_from_request(
            request,
            action="verification_event",
            entity_type="document",
            entity_id=document.id,
            summary=f"Document {'download' if download else 'view'}: {document.document_type}",
            details={
                "driver_id": document.driver_id,
                "document_type": document.document_type,
                "access_action": "download" if download else "view",
            },
        )
        return serve_stored_document(
            document.file,
            download=download,
            download_name=f"driver-{document.driver_id}-{document.document_type}",
        )
