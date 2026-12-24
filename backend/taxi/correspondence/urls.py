from django.urls import path

from correspondence import views

urlpatterns = [
    path("correspondence/identity/", views.identity_view),
    path("correspondence/catalog/", views.catalog_view),
    path("correspondence/lookups/", views.lookups_view),
    path("correspondence/dashboard/", views.dashboard_view),
    path("correspondence/documents/", views.documents_view),
    path("correspondence/documents/export/", views.documents_export_view),
    path("correspondence/letterhead/pdf/", views.letterhead_pdf_view),
    path("correspondence/letterhead/word/", views.letterhead_word_view),
    path("correspondence/stamp/usage/", views.stamp_usage_view),
    path("correspondence/stamp/preview/", views.stamp_preview_view),
    path("correspondence/signature/preview/", views.signature_preview_view),
    path("correspondence/documents/<int:pk>/", views.document_detail_view),
    path("correspondence/documents/<int:pk>/void/", views.document_void_view),
    path("correspondence/documents/<int:pk>/translate/", views.document_translate_view),
    path("correspondence/translate/", views.translate_fields_view),
    path("correspondence/documents/<int:pk>/transition/", views.document_transition_view),
    path("correspondence/documents/<int:pk>/pdf/", views.document_pdf_view),
    path("correspondence/documents/<int:pk>/word/", views.document_word_view),
    path("correspondence/documents/<int:pk>/share/", views.document_share_view),
    path("correspondence/documents/<int:pk>/email/", views.document_email_view),
    path("correspondence/documents/<int:pk>/register/", views.document_register_meta_view),
    path("correspondence/documents/<int:pk>/employees/", views.document_employee_links_view),
    path("correspondence/register/categories/", views.register_categories_view),
    path("correspondence/employees/<str:employee_number>/documents/", views.employee_documents_view),
    path("correspondence/templates/", views.custom_template_view),
    path("correspondence/verify/<uuid:token>/", views.verify_document_view),
    path("correspondence/shared/<uuid:token>/", views.shared_document_view),
]
