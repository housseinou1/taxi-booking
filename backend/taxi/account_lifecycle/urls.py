from django.urls import path

from . import views

urlpatterns = [
    path("archives/<str:domain>/", views.account_archives),
    path("<int:user_id>/", views.account_detail),
    path("<int:user_id>/history/", views.account_history),
    path("<int:user_id>/dependencies/", views.dependency_view),
    path("<int:user_id>/suspend/", views.suspend_view),
    path("<int:user_id>/reactivate/", views.reactivate_view),
    path("<int:user_id>/deactivate/", views.deactivate_view),
    path("<int:user_id>/remove/", views.remove_view),
    path("<int:user_id>/permanent-delete/", views.delete_view),
    path("<int:user_id>/anonymize/", views.anonymize_view),
    path("<int:user_id>/edit/", views.edit_view),
]
