from django.contrib import admin

from .models import ContactMessage, VehicleMaintenanceReminder


@admin.register(ContactMessage)
class ContactMessageAdmin(admin.ModelAdmin):
    list_display = ("reference", "name", "email", "topic", "department", "status", "created_at")
    list_filter = ("status", "department", "topic")
    search_fields = ("reference", "name", "email", "message")
    readonly_fields = ("reference", "ip_address", "user_agent", "created_at", "updated_at")


admin.site.register(VehicleMaintenanceReminder)
