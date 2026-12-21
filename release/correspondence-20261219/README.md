# Administrative Correspondence & Documents — local review pack

This folder is the local CEO review pack for the correspondence module.

- Screenshots: `screenshots/`
- Sample letters: `samples/`
- Security report: `SECURITY_VERIFICATION_REPORT.md`

Local commands (from `backend/taxi`):

```
python manage.py migrate correspondence
python manage.py test correspondence.tests.test_correspondence
python manage.py generate_sample_letters --output ../../release/correspondence-20261219/samples
python manage.py backup_correspondence
```

Do not deploy to production until the Founder & CEO approves in writing.
