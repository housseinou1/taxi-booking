from django.urls import path

from ambassadors import views

urlpatterns = [
    path("me/", views.me, name="ambassador-me"),
    path("attribute/", views.attribute, name="ambassador-attribute"),
    path("withdraw/", views.withdraw, name="ambassador-withdraw"),
    path("code/<str:code>/", views.resolve_code, name="ambassador-code"),
    path("admin/summary/", views.summary, name="ambassador-admin-summary"),
    path("admin/referrals/", views.referrals, name="ambassador-admin-referrals"),
    path("admin/referrals/<int:referral_id>/reject/", views.reject_referral, name="ambassador-admin-reject"),
    path("admin/referrals/<int:referral_id>/review/", views.review, name="ambassador-admin-review"),
    path("admin/withdrawals/", views.withdrawal_list, name="ambassador-admin-withdrawals"),
    path("admin/withdrawals/<int:withdrawal_id>/approve/", views.approve_payout, name="ambassador-admin-approve-payout"),
    path("admin/withdrawals/<int:withdrawal_id>/reject/", views.reject_payout, name="ambassador-admin-reject-payout"),
    path("admin/withdrawals/<int:withdrawal_id>/process/", views.process_payout, name="ambassador-admin-process-payout"),
    path("admin/withdrawals/<int:withdrawal_id>/result/", views.record_payout, name="ambassador-admin-record-payout"),
    path("admin/settings/", views.update_settings, name="ambassador-admin-settings"),
    path("admin/export.csv", views.export_csv, name="ambassador-admin-export"),
]
