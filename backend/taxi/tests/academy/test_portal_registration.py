"""Academy portal: one registration notice, no redirect loop."""

from django.contrib import messages
from django.contrib.auth import get_user_model
from django.contrib.messages.storage.fallback import FallbackStorage
from django.http import HttpResponse
from django.test import RequestFactory, TestCase

from academy.models import AcademyStudent, Course, CourseModule, Question
from academy.portal_common import PORTAL_TEXT

User = get_user_model()


class PortalRegistrationNoticeTests(TestCase):
    def setUp(self):
        self.rider = User.objects.create_user(
            email="rider-not-student@test.local",
            password="Pass12345!",
            user_type="rider",
            first_name="Amina",
            last_name="Diallo",
        )

    def test_language_catalogs_match(self):
        english = set(PORTAL_TEXT["en"])
        self.assertEqual(english, set(PORTAL_TEXT["fr"]))
        self.assertEqual(english, set(PORTAL_TEXT["ar"]))

    def test_anonymous_homepage_has_no_registration_notice(self):
        response = self.client.get("/academy/")
        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, 'class="acad-notice"')
        self.assertNotContains(response, "Complete your student registration to continue.")

    def test_incomplete_account_does_not_loop_and_shows_one_notice(self):
        self.client.force_login(self.rider)
        dashboard = self.client.get("/academy/portal/dashboard/")
        self.assertEqual(dashboard.status_code, 302)
        self.assertIn("/academy/portal/register/", dashboard["Location"])

        home = self.client.get("/academy/")
        self.assertEqual(home.status_code, 200)
        self.assertEqual(home.content.count(b'class="acad-notice"'), 1)
        self.assertEqual(
            home.content.count(b"Complete your student registration to continue."), 1
        )

        again = self.client.get("/academy/")
        self.assertEqual(again.content.count(b'class="acad-notice"'), 1)

        register = self.client.get("/academy/portal/register/")
        self.assertEqual(register.status_code, 200)
        self.assertNotContains(register, 'class="acad-notice"')
        self.assertContains(register, "Complete your student registration")
        self.assertNotContains(register, 'name="password"')

    def test_queued_duplicate_messages_render_once(self):
        self.client.force_login(self.rider)
        request = RequestFactory().get("/academy/")
        request.session = self.client.session
        request._messages = FallbackStorage(request)
        text = "Complete your student registration to continue."
        for _ in range(6):
            messages.info(request, text)
        response = HttpResponse()
        request._messages.update(response)
        request.session.save()
        if "messages" in response.cookies:
            self.client.cookies["messages"] = response.cookies["messages"].value
        self.assertTrue(request.session.get("_messages") or "messages" in self.client.cookies)

        home = self.client.get("/academy/")
        self.assertEqual(home.content.count(text.encode()), 1)

    def test_student_pages_render(self):
        self.client.force_login(self.rider)
        self.client.post(
            "/academy/portal/register/",
            {
                "first_name": "Amina",
                "last_name": "Diallo",
                "date_of_birth": "2000-01-15",
                "id_type": "nin",
                "national_id": "EF24680",
            },
        )
        course = Course.objects.create(
            title="Safety",
            description="Stored course text stays as authored.",
            audience="rider",
            passing_score=80,
            status="published",
        )
        CourseModule.objects.create(course=course, title="Intro", content_type="text", content="Welcome", order=1)
        Question.objects.create(
            course=course,
            question_type="tf",
            text="Always wear a seatbelt?",
            options=[],
            correct_answer="true",
            points=1,
        )
        for path in (
            "/academy/portal/courses/",
            f"/academy/portal/courses/{course.id}/",
            "/academy/portal/certificates/",
            "/academy/portal/cv/",
            "/academy/?lang=fr",
        ):
            page = self.client.get(path)
            self.assertEqual(page.status_code, 200, path)
            self.assertNotContains(page, 'class="acad-notice" role="status"')

    def test_registered_student_sees_no_notice(self):
        self.client.force_login(self.rider)
        response = self.client.post(
            "/academy/portal/register/",
            {
                "first_name": "Amina",
                "last_name": "Diallo",
                "date_of_birth": "2000-01-15",
                "id_type": "nin",
                "national_id": "AB12345",
            },
        )
        self.assertEqual(response.status_code, 302)
        self.assertIn("/academy/portal/dashboard/", response["Location"])
        self.rider.refresh_from_db()
        self.assertEqual(self.rider.user_type, "rider")
        self.assertEqual(AcademyStudent.objects.filter(user=self.rider).count(), 1)

        student = AcademyStudent.objects.get(user=self.rider)
        dashboard = self.client.get("/academy/portal/dashboard/")
        self.assertEqual(dashboard.status_code, 200)
        self.assertNotContains(dashboard, 'class="acad-notice"')
        self.assertContains(dashboard, student.student_number)
        self.assertNotContains(dashboard, "AB12345")

    def test_open_redirect_is_rejected(self):
        self.client.force_login(self.rider)
        self.client.post(
            "/academy/portal/register/",
            {
                "first_name": "Amina",
                "last_name": "Diallo",
                "date_of_birth": "2000-01-15",
                "id_type": "nin",
                "national_id": "CD67890",
            },
        )
        response = self.client.get("/academy/portal/login/?next=https://evil.example/academy/")
        self.assertEqual(response.status_code, 302)
        self.assertNotIn("evil.example", response["Location"])
        self.assertIn("/academy/portal/dashboard/", response["Location"])

    def test_arabic_sets_rtl(self):
        response = self.client.get("/academy/?lang=ar")
        self.assertContains(response, 'dir="rtl"')
        self.assertContains(response, "أكاديمية يالا")
        self.assertNotContains(response, "Complete your student registration to continue.")
