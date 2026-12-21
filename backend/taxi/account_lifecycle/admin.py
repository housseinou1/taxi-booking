from django.contrib import admin

from .models import AccountAuditEvent, AccountDataRequest, AccountRecord

admin.site.register(AccountRecord)
admin.site.register(AccountAuditEvent)
admin.site.register(AccountDataRequest)
