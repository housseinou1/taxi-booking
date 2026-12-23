from django.urls import path

from . import views

urlpatterns = [
    path("dashboard/", views.dashboard_view),
    path("lookups/", views.lookups_view),
    path("recipients/search/", views.recipient_search_view),
    path("templates/", views.templates_view),
    path("templates/<int:pk>/", views.template_detail_view),
    path("<int:pk>/", views.broadcast_detail_view),
    path("<int:pk>/image/", views.broadcast_image_view),
    path("<int:pk>/preview/", views.broadcast_preview_view),
    path("<int:pk>/send/", views.broadcast_send_view),
    path("<int:pk>/schedule/", views.broadcast_schedule_view),
    path("<int:pk>/cancel/", views.broadcast_cancel_view),
    path("<int:pk>/report/", views.broadcast_report_view),
    path("", views.broadcasts_view),
]
