#!/usr/bin/env python3
"""Submit the approved YALA iOS builds for App Store review.

Reads ASC_KEY_ID, ASC_ISSUER_ID, and ASC_PRIVATE_KEY from the environment.
Prints statuses and Apple error text. Does not print the API key.
"""

import base64
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

import jwt

APPS = [
    ("YALA Driver", "com.yala.driver.mr", "1.4.7", "36"),
    ("YALA Delivery", "com.yala.delivery.mr", "1.0.9", "25"),
]
WHATS_NEW = {
    "com.yala.rider.mr": "A clearer profile and account, delivery ordering and tracking, and safer payments.",
    "com.yala.driver.mr": "A clearer profile and account, and Go Online and Go Offline controls without extra transition sounds.",
    "com.yala.delivery.mr": "A clearer profile, navigation, and Go Online and Go Offline controls, with Mauritanian branding.",
}
API = "https://api.appstoreconnect.apple.com"


def private_key():
    key = os.environ.get("ASC_PRIVATE_KEY") or os.environ.get("ASC_PRIVATE_KEY_BASE64") or ""
    if "BEGIN PRIVATE KEY" not in key:
        key = base64.b64decode(key).decode()
    if "BEGIN PRIVATE KEY" not in key:
        raise SystemExit("ASC private key is missing")
    return key


def token():
    key = private_key()
    now = int(time.time())
    return jwt.encode(
        {"iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 900, "aud": "appstoreconnect-v1"},
        key,
        algorithm="ES256",
        headers={"kid": os.environ["ASC_KEY_ID"], "typ": "JWT"},
    )


def request(method, path, body=None, auth=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(
        API + path,
        data=data,
        method=method,
        headers={
            "Authorization": "Bearer " + auth,
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "yala-release",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as response:
            raw = response.read().decode()
            return response.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")
        print(method, path, error.code)
        try:
            parsed = json.loads(detail)
            for item in parsed.get("errors", []):
                print(" ", item.get("status"), item.get("code"), item.get("title"), item.get("detail"))
        except json.JSONDecodeError:
            print(" ", detail[:500])
        return error.code, {}


def resolve_pending(auth, name, app_id, marketing):
    """Clear stale pending releases so the new version is the only one in flight.

    - Releases versions stuck in PENDING_DEVELOPER_RELEASE (approved but
      never published).
    - Deletes PREPARE_FOR_SUBMISSION versions that are not the target.
    - Cancels open review submissions for other version strings.
    """
    status, payload = request(
        auth=auth,
        method="GET",
        path=f"/v1/apps/{app_id}/appStoreVersions?" + urllib.parse.urlencode({"limit": 10, "filter[platform]": "IOS"}),
    )
    for version in payload.get("data", []):
        attributes = version.get("attributes", {})
        state = attributes.get("appStoreState")
        string = attributes.get("versionString")
        if state == "PENDING_DEVELOPER_RELEASE":
            release_status, _ = request(
                auth=auth,
                method="POST",
                path="/v1/appStoreVersionReleaseRequests",
                body={
                    "data": {
                        "type": "appStoreVersionReleaseRequests",
                        "relationships": {
                            "appStoreVersion": {"data": {"type": "appStoreVersions", "id": version["id"]}},
                        },
                    }
                },
            )
            print("RELEASED", name, string, "http", release_status)
        elif state == "PREPARE_FOR_SUBMISSION" and string != marketing:
            delete_status, _ = request(auth=auth, method="DELETE", path=f"/v1/appStoreVersions/{version['id']}")
            print("DELETED_STALE", name, string, "http", delete_status)
    status, payload = request(
        auth=auth,
        method="GET",
        path="/v1/reviewSubmissions?" + urllib.parse.urlencode({"filter[app]": app_id, "limit": 5}),
    )
    for submission in payload.get("data", []):
        state = submission.get("attributes", {}).get("state")
        if state in ("READY_FOR_REVIEW", "WAITING_FOR_REVIEW", "IN_REVIEW"):
            cancel_status, _ = request(
                auth=auth,
                method="PATCH",
                path=f"/v1/reviewSubmissions/{submission['id']}",
                body={
                    "data": {
                        "type": "reviewSubmissions",
                        "id": submission["id"],
                        "attributes": {"canceled": True},
                    }
                },
            )
            print("CANCELLED_SUBMISSION", name, submission["id"], state, "http", cancel_status)


def submit_one(auth, name, bundle_id, marketing, build_number):
    print("APP", name, marketing, build_number)
    status, payload = request(auth=auth, method="GET", path="/v1/apps?" + urllib.parse.urlencode({"filter[bundleId]": bundle_id, "limit": 1}))
    apps = payload.get("data", [])
    if status != 200 or not apps:
        print("RESULT", name, "app-not-found")
        return False
    app_id = apps[0]["id"]
    resolve_pending(auth, name, app_id, marketing)
    query = urllib.parse.urlencode({"filter[app]": app_id, "filter[version]": build_number, "limit": 5})
    status, payload = request(auth=auth, method="GET", path="/v1/builds?" + query)
    builds = payload.get("data", [])
    if not builds:
        print("RESULT", name, "build-not-found")
        return False
    build = builds[0]
    attributes = build.get("attributes", {})
    processing = attributes.get("processingState")
    print("BUILD", build["id"], processing)
    if attributes.get("usesNonExemptEncryption") is None:
        patch_status, _ = request(
            auth=auth,
            method="PATCH",
            path=f"/v1/builds/{build['id']}",
            body={
                "data": {
                    "type": "builds",
                    "id": build["id"],
                    "attributes": {"usesNonExemptEncryption": False},
                }
            },
        )
        print("EXPORT_COMPLIANCE", name, "declared", "http", patch_status)
    if processing != "VALID":
        print("RESULT", name, "build-processing", processing)
        return False
    query = urllib.parse.urlencode({
        "filter[platform]": "IOS",
        "filter[versionString]": marketing,
        "limit": 1,
    })
    status, payload = request(auth=auth, method="GET", path=f"/v1/apps/{app_id}/appStoreVersions?{query}")
    versions = payload.get("data", [])
    if versions:
        version_id = versions[0]["id"]
        print("VERSION", version_id, versions[0].get("attributes", {}).get("appStoreState"))
    else:
        status, payload = request(
            auth=auth,
            method="POST",
            path="/v1/appStoreVersions",
            body={
                "data": {
                    "type": "appStoreVersions",
                    "attributes": {
                        "platform": "IOS",
                        "versionString": marketing,
                        "releaseType": "AFTER_APPROVAL",
                    },
                    "relationships": {"app": {"data": {"type": "apps", "id": app_id}}},
                }
            },
        )
        if status not in (200, 201):
            print("RESULT", name, "version-create-failed")
            return False
        version_id = payload["data"]["id"]
        print("VERSION", version_id, "created")
    status, payload = request(auth=auth, method="GET", path=f"/v1/appStoreVersions/{version_id}/appStoreVersionLocalizations")
    localizations = payload.get("data", [])
    note = WHATS_NEW[bundle_id]
    if localizations:
        loc_id = localizations[0]["id"]
        request(
            auth=auth,
            method="PATCH",
            path=f"/v1/appStoreVersionLocalizations/{loc_id}",
            body={"data": {"type": "appStoreVersionLocalizations", "id": loc_id, "attributes": {"whatsNew": note}}},
        )
    else:
        request(
            auth=auth,
            method="POST",
            path="/v1/appStoreVersionLocalizations",
            body={
                "data": {
                    "type": "appStoreVersionLocalizations",
                    "attributes": {"locale": "en-US", "whatsNew": note},
                    "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": version_id}}},
                }
            },
        )
    status, _payload = request(
        auth=auth,
        method="PATCH",
        path=f"/v1/appStoreVersions/{version_id}/relationships/build",
        body={"data": {"type": "builds", "id": build["id"]}},
    )
    if status not in (200, 204):
        print("RESULT", name, "build-attach-failed")
        return False
    status, payload = request(
        auth=auth,
        method="POST",
        path="/v1/reviewSubmissions",
        body={
            "data": {
                "type": "reviewSubmissions",
                "relationships": {"app": {"data": {"type": "apps", "id": app_id}}},
            }
        },
    )
    if status not in (200, 201):
        print("RESULT", name, "review-submission-create-failed")
        return False
    submission_id = payload["data"]["id"]
    for attempt in range(3):
        status, _payload = request(
            auth=auth,
            method="POST",
            path="/v1/reviewSubmissionItems",
            body={
                "data": {
                    "type": "reviewSubmissionItems",
                    "relationships": {
                        "reviewSubmission": {"data": {"type": "reviewSubmissions", "id": submission_id}},
                        "appStoreVersion": {"data": {"type": "appStoreVersions", "id": version_id}},
                    },
                }
            },
        )
        if status in (200, 201) or status != 409:
            break
        time.sleep(20)
    if status not in (200, 201):
        print("RESULT", name, "review-item-failed")
        return False
    status, payload = request(
        auth=auth,
        method="PATCH",
        path=f"/v1/reviewSubmissions/{submission_id}",
        body={
            "data": {
                "type": "reviewSubmissions",
                "id": submission_id,
                "attributes": {"submitted": True},
            }
        },
    )
    state = payload.get("data", {}).get("attributes", {}).get("state")
    print("RESULT", name, "submitted" if status in (200, 201) else "submit-failed", state or "")
    return status in (200, 201)


def status_one(auth, name, bundle_id, marketing, build_number):
    print("APP", name, marketing, build_number)
    status, payload = request(
        auth=auth,
        method="GET",
        path="/v1/apps?" + urllib.parse.urlencode({"filter[bundleId]": bundle_id, "limit": 1}),
    )
    apps = payload.get("data", [])
    if status != 200 or not apps:
        print("RESULT", name, "app-not-found")
        return False
    app_id = apps[0]["id"]
    status, payload = request(
        auth=auth,
        method="GET",
        path=f"/v1/apps/{app_id}/appStoreVersions?" + urllib.parse.urlencode({"limit": 6}),
    )
    for version in payload.get("data", []):
        attributes = version.get("attributes", {})
        print(
            "VERSION",
            attributes.get("versionString"),
            attributes.get("appStoreState"),
            attributes.get("releaseType"),
            version["id"],
        )
        build_status, build_payload = request(auth=auth, method="GET", path=f"/v1/appStoreVersions/{version['id']}/build")
        attached = build_payload.get("data") or {}
        attached_attributes = attached.get("attributes", {})
        print(
            "ATTACHED",
            attached_attributes.get("version"),
            attached_attributes.get("processingState"),
            attached.get("id", "none"),
            "http",
            build_status,
        )
    query = urllib.parse.urlencode({"filter[app]": app_id, "sort": "-uploadedDate", "limit": 4})
    status, payload = request(auth=auth, method="GET", path="/v1/builds?" + query)
    for build in payload.get("data", []):
        attributes = build.get("attributes", {})
        print("RECENT_BUILD", attributes.get("version"), attributes.get("processingState"), attributes.get("uploadedDate"))
    return status == 200


def main():
    auth = token()
    action = status_one if "--status" in sys.argv else submit_one
    ok = True
    for app in APPS:
        if not action(auth, *app):
            ok = False
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
