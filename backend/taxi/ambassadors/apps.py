from django.apps import AppConfig


class AmbassadorsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "ambassadors"
    verbose_name = "YALA Ambassador Program"

    def ready(self):
        from ambassadors import signals  # noqa: F401
