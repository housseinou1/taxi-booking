from django.urls import path

from .admin_chat_views import (
    admin_attach_chat_to_dispute,
    admin_chat_cases,
    admin_chat_history,
    admin_hide_message,
    admin_review_chat_report,
    admin_suspend_chat_user,
    admin_warn_chat_user,
)
from .message_views import (
    delivery_messages_list,
    delivery_messages_read,
    delivery_messages_report,
    delivery_messages_send,
    delivery_messages_unread,
)
from .chat_views import (
    delivery_call_session,
    delivery_chat_messages,
    delivery_chat_send,
    delivery_chat_templates,
)
from .admin_operations_views import (
    admin_deliveries_directory,
    admin_delivery_city_analytics,
    admin_delivery_detail,
    admin_delivery_tracking,
)
from .admin_courier_views import (
    admin_courier_profile,
    admin_courier_requirements,
    admin_courier_requirements_audit,
)
from .admin_views import (
    admin_courier_deliveries,
    admin_courier_detail,
    admin_courier_document,
    admin_courier_document_approve,
    admin_courier_document_reject,
    admin_courier_document_request_replacement,
    admin_courier_document_request_info,
    admin_courier_reactivate,
    admin_courier_signature,
    admin_courier_suspend,
    admin_couriers_list,
    admin_delivery_overview,
    admin_merchants_directory,
)
from .walking_admin_views import (
    admin_walking_activate,
    admin_walking_config,
    admin_walking_couriers,
    admin_walking_deactivate,
)
from .views import (
    accept_delivery,
    admin_analytics,
    admin_disputes,
    approve_delivery_exception,
    arrive_pickup,
    available_deliveries,
    business_account_detail,
    business_accounts_list,
    cancel_delivery,
    confirm_delivery,
    confirm_stop,
    courier_account_dashboard,
    courier_earnings,
    courier_location,
    courier_onboarding,
    courier_profile,
    courier_profile_setup_submit,
    courier_vehicle_setup,
    create_dispute,
    customer_confirm_pickup,
    customer_delivery_terms,
    decline_delivery,
    delivery_detail,
    delivery_tracking,
    driver_delivery_mode,
    estimate_delivery_fare,
    my_deliveries,
    offer_timeout,
    pay_delivery,
    pickup_delivery,
    rate_delivery,
    report_delivery_problem,
    report_delivery_exception,
    request_delivery,
    resolve_dispute,
    refund_delivery_exception,
    reject_delivery_exception,
    service_categories,
    start_delivery,
    walking_delivery_config,
)


urlpatterns = [
    # Rider endpoints
    path("estimate/", estimate_delivery_fare, name="delivery-estimate"),
    path("request/", request_delivery, name="delivery-request"),
    path("mine/", my_deliveries, name="delivery-mine"),
    path("categories/", service_categories, name="delivery-categories"),
    path("walking/config/", walking_delivery_config, name="delivery-walking-config"),
    path("customer/terms/", customer_delivery_terms, name="delivery-customer-terms"),
    path("<int:delivery_id>/", delivery_detail, name="delivery-detail"),
    path("<int:delivery_id>/tracking/", delivery_tracking, name="delivery-tracking"),
    path("<int:delivery_id>/cancel/", cancel_delivery, name="delivery-cancel"),
    path("<int:delivery_id>/confirm-pickup/", customer_confirm_pickup, name="delivery-confirm-pickup"),
    path("<int:delivery_id>/report/", report_delivery_problem, name="delivery-report"),
    path("<int:delivery_id>/rate/", rate_delivery, name="delivery-rate"),
    path("<int:delivery_id>/pay/", pay_delivery, name="delivery-pay"),
    path("<int:delivery_id>/dispute/", create_dispute, name="delivery-dispute"),
    path("<int:delivery_id>/messages/", delivery_messages_list, name="delivery-messages"),
    path("<int:delivery_id>/messages/send/", delivery_messages_send, name="delivery-messages-send"),
    path("<int:delivery_id>/messages/read/", delivery_messages_read, name="delivery-messages-read"),
    path("<int:delivery_id>/messages/report/", delivery_messages_report, name="delivery-messages-report"),
    path("<int:delivery_id>/messages/unread/", delivery_messages_unread, name="delivery-messages-unread"),
    path("<int:delivery_id>/chat/templates/", delivery_chat_templates, name="delivery-chat-templates"),
    path("<int:delivery_id>/chat/", delivery_chat_messages, name="delivery-chat-messages"),
    path("<int:delivery_id>/chat/send/", delivery_chat_send, name="delivery-chat-send"),
    path("<int:delivery_id>/call-session/", delivery_call_session, name="delivery-call-session"),

    # Driver endpoints
    path("available/", available_deliveries, name="delivery-available"),
    path("<int:delivery_id>/accept/", accept_delivery, name="delivery-accept"),
    path("<int:delivery_id>/decline/", decline_delivery, name="delivery-decline"),
    path("<int:delivery_id>/offer-timeout/", offer_timeout, name="delivery-offer-timeout"),
    path("<int:delivery_id>/arrive/", arrive_pickup, name="delivery-arrive"),
    path("<int:delivery_id>/pickup/", pickup_delivery, name="delivery-pickup"),
    path("<int:delivery_id>/start/", start_delivery, name="delivery-start"),
    path("<int:delivery_id>/confirm/", confirm_delivery, name="delivery-confirm"),
    path(
        "<int:delivery_id>/exception/",
        report_delivery_exception,
        name="delivery-exception",
    ),
    path(
        "<int:delivery_id>/stops/<int:stop_id>/confirm/",
        confirm_stop,
        name="delivery-stop-confirm",
    ),
    path("driver/mode/", driver_delivery_mode, name="delivery-driver-mode"),
    path("courier/onboarding/", courier_onboarding, name="delivery-courier-onboarding"),
    path("courier/vehicle-setup/", courier_vehicle_setup, name="delivery-courier-vehicle-setup"),
    path(
        "courier/profile-setup/submit/",
        courier_profile_setup_submit,
        name="delivery-courier-profile-setup-submit",
    ),
    path("courier/profile/", courier_profile, name="delivery-courier-profile"),
    path("courier/account/", courier_account_dashboard, name="delivery-courier-account"),
    path("courier/location/", courier_location, name="delivery-courier-location"),
    path("courier/earnings/", courier_earnings, name="delivery-courier-earnings"),

    # Admin endpoints
    path("admin/analytics/", admin_analytics, name="delivery-admin-analytics"),
    # Phase 5 — Delivery / courier management module (additive, admin-only)
    path("admin/overview/", admin_delivery_overview, name="delivery-admin-overview"),
    path("admin/couriers/", admin_couriers_list, name="delivery-admin-couriers"),
    # Walking courier category — rate card, limits and roster (additive)
    path(
        "admin/walking/config/",
        admin_walking_config,
        name="delivery-admin-walking-config",
    ),
    path(
        "admin/walking/activate/",
        admin_walking_activate,
        name="delivery-admin-walking-activate",
    ),
    path(
        "admin/walking/deactivate/",
        admin_walking_deactivate,
        name="delivery-admin-walking-deactivate",
    ),
    path(
        "admin/walking/couriers/",
        admin_walking_couriers,
        name="delivery-admin-walking-couriers",
    ),
    # Task 7 — admin delivery directory, read-only detail/tracking, city analytics (additive)
    path("admin/deliveries/", admin_deliveries_directory, name="delivery-admin-deliveries"),
    path(
        "admin/deliveries/<int:delivery_id>/",
        admin_delivery_detail,
        name="delivery-admin-delivery-detail",
    ),
    path(
        "admin/deliveries/<int:delivery_id>/tracking/",
        admin_delivery_tracking,
        name="delivery-admin-delivery-tracking",
    ),
    path(
        "admin/analytics/cities/",
        admin_delivery_city_analytics,
        name="delivery-admin-city-analytics",
    ),
    # Courier management (professional profile, vehicle-type document verification,
    # requirement audit) — read-only; approvals stay in the audited approval paths.
    path(
        "admin/couriers/requirements-audit/",
        admin_courier_requirements_audit,
        name="delivery-admin-courier-requirements-audit",
    ),
    path(
        "admin/couriers/<int:driver_id>/profile/",
        admin_courier_profile,
        name="delivery-admin-courier-profile",
    ),
    path(
        "admin/couriers/<int:driver_id>/requirements/",
        admin_courier_requirements,
        name="delivery-admin-courier-requirements",
    ),
    path(
        "admin/couriers/<int:driver_id>/",
        admin_courier_detail,
        name="delivery-admin-courier-detail",
    ),
    path(
        "admin/couriers/<int:driver_id>/deliveries/",
        admin_courier_deliveries,
        name="delivery-admin-courier-deliveries",
    ),
    path(
        "admin/couriers/<int:driver_id>/documents/<int:document_id>/",
        admin_courier_document,
        name="delivery-admin-courier-document",
    ),
    path(
        "admin/couriers/<int:driver_id>/documents/<int:document_id>/approve/",
        admin_courier_document_approve,
        name="delivery-admin-courier-document-approve",
    ),
    path(
        "admin/couriers/<int:driver_id>/documents/<int:document_id>/reject/",
        admin_courier_document_reject,
        name="delivery-admin-courier-document-reject",
    ),
    path(
        "admin/couriers/<int:driver_id>/documents/<int:document_id>/request-replacement/",
        admin_courier_document_request_replacement,
        name="delivery-admin-courier-document-request-replacement",
    ),
    path(
        "admin/couriers/<int:driver_id>/documents/<int:document_id>/request-info/",
        admin_courier_document_request_info,
        name="delivery-admin-courier-document-request-info",
    ),
    path(
        "admin/couriers/<int:driver_id>/signature/",
        admin_courier_signature,
        name="delivery-admin-courier-signature",
    ),
    path(
        "admin/couriers/<int:driver_id>/suspend/",
        admin_courier_suspend,
        name="delivery-admin-courier-suspend",
    ),
    path(
        "admin/couriers/<int:driver_id>/reactivate/",
        admin_courier_reactivate,
        name="delivery-admin-courier-reactivate",
    ),
    path(
        "admin/merchants/",
        admin_merchants_directory,
        name="delivery-admin-merchants",
    ),
    path("admin/disputes/", admin_disputes, name="delivery-admin-disputes"),
    path(
        "admin/deliveries/<int:delivery_id>/exceptions/approve/",
        approve_delivery_exception,
        name="delivery-admin-exception-approve",
    ),
    path(
        "admin/deliveries/<int:delivery_id>/exceptions/reject/",
        reject_delivery_exception,
        name="delivery-admin-exception-reject",
    ),
    path(
        "admin/deliveries/<int:delivery_id>/exceptions/refund/",
        refund_delivery_exception,
        name="delivery-admin-exception-refund",
    ),
    path(
        "admin/disputes/<int:dispute_id>/resolve/",
        resolve_dispute,
        name="delivery-admin-dispute-resolve",
    ),
    path("admin/chat/cases/", admin_chat_cases, name="delivery-admin-chat-cases"),
    path("admin/chat/<int:delivery_id>/", admin_chat_history, name="delivery-admin-chat-history"),
    path(
        "admin/chat/messages/<int:message_id>/hide/",
        admin_hide_message,
        name="delivery-admin-chat-hide-message",
    ),
    path(
        "admin/chat/<int:delivery_id>/warn/",
        admin_warn_chat_user,
        name="delivery-admin-chat-warn",
    ),
    path(
        "admin/chat/<int:delivery_id>/suspend/",
        admin_suspend_chat_user,
        name="delivery-admin-chat-suspend",
    ),
    path(
        "admin/chat/<int:delivery_id>/attach-dispute/",
        admin_attach_chat_to_dispute,
        name="delivery-admin-chat-attach-dispute",
    ),
    path(
        "admin/chat/reports/<int:report_id>/review/",
        admin_review_chat_report,
        name="delivery-admin-chat-review-report",
    ),
    path("admin/business-accounts/", business_accounts_list, name="delivery-business-accounts"),
    path(
        "admin/business-accounts/<int:account_id>/",
        business_account_detail,
        name="delivery-business-account-detail",
    ),
]
