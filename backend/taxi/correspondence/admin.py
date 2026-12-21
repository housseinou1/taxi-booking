from django.contrib import admin

from correspondence.models import (
    CompanyIdentitySettings,
    CorrespondenceDocument,
    CorrespondenceTemplate,
    CorrespondenceVersion,
    ReferenceCounter,
)

admin.site.register(CompanyIdentitySettings)
admin.site.register(CorrespondenceDocument)
admin.site.register(CorrespondenceTemplate)
admin.site.register(CorrespondenceVersion)
admin.site.register(ReferenceCounter)
