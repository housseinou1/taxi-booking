#!/usr/bin/env python3
"""Submit an iOS build to App Store review via the App Store Connect API.

Runs in CI (secrets: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY_BASE64).
Inputs via env: BUNDLE_ID, VERSION (marketing version), BUILD_NUMBER.

Flow:
  1. Mint ES256 JWT.
  2. Resolve the app by bundle id.
  3. Create or reuse an editable appStoreVersion for VERSION.
  4. Find the processed build (version=BUILD_NUMBER, app version=VERSION).
  5. Attach the build to the version.
  6. Copy localizations from the previous version; set whatsNew.
  7. Create a reviewSubmission + item and mark it submitted.
"""

import base64
import json
import os
import sys
import time

import jwt
import requests

BASE = "https://api.appstoreconnect.apple.com"
WHATS_NEW = {
    "en-US": "Bug fixes and performance improvements.",
    "fr-FR": "Corrections de bugs et améliorations de performances.",
    "ar-SA": "إصلاحات للأخطاء وتحسينات في الأداء.",
}


def make_jwt(key_id, issuer_id, private_key):
    now = int(time.time())
    payload = {"iss": issuer_id, "iat": now, "exp": now + 20 * 60,
               "aud": "appstoreconnect-v1"}
    return jwt.encode(payload, private_key, algorithm="ES256",
                      headers={"kid": key_id, "typ": "JWT"})


class ASC:
    def __init__(self):
        self.key_id = os.environ["ASC_KEY_ID"]
        self.issuer_id = os.environ["ASC_ISSUER_ID"]
        self.private_key = base64.b64decode(
            os.environ["ASC_PRIVATE_KEY_BASE64"]).decode()

    def _token(self):
        return make_jwt(self.key_id, self.issuer_id, self.private_key)

    def request(self, method, path, body=None, params=None):
        url = f"{BASE}{path}"
        resp = requests.request(
            method, url, params=params,
            json={"data": body} if body else None,
            headers={"Authorization": f"Bearer {self._token()}"},
            timeout=60,
        )
        if resp.status_code == 204:
            return {}
        try:
            data = resp.json()
        except ValueError:
            data = {"raw": resp.text[:500]}
        if resp.status_code >= 400:
            raise RuntimeError(f"{method} {path} -> {resp.status_code}: "
                               f"{json.dumps(data)[:800]}")
        return data

    def get(self, path, **kw):
        return self.request("GET", path, **kw)

    def post(self, path, body):
        return self.request("POST", path, body=body)

    def patch(self, path, body):
        return self.request("PATCH", path, body=body)


def find_app(asc, bundle_id):
    data = asc.get("/v1/apps", params={"filter[bundleId]": bundle_id})
    apps = data.get("data", [])
    if not apps:
        raise RuntimeError(f"No app found for bundle id {bundle_id}")
    return apps[0]["id"]


def find_or_create_version(asc, app_id, version):
    data = asc.get(f"/v1/apps/{app_id}/appStoreVersions",
                   params={"filter[platform]": "IOS",
                           "filter[versionString]": version})
    for v in data.get("data", []):
        state = v["attributes"]["appStoreState"]
        editable = {"PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED",
                    "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"}
        if state in editable:
            print(f"Reusing existing version {v['id']} (state={state})")
            return v["id"]
        print(f"Version {version} exists in state {state} — not editable")
        return None
    print(f"Creating appStoreVersion {version}")
    data = asc.post("/v1/appStoreVersions", {
        "type": "appStoreVersions",
        "attributes": {"platform": "IOS", "versionString": version,
                       "releaseType": "MANUAL"},
        "relationships": {"app": {"data": {"type": "apps", "id": app_id}}},
    })
    return data["data"]["id"]


def attach_build(asc, app_id, version, build_number, version_id):
    data = asc.get("/v1/builds", params={
        "filter[app]": app_id,
        "filter[preReleaseVersion.version]": version,
        "filter[version]": build_number,
        "filter[expired]": "false",
        "sort": "-uploadedDate",
    })
    builds = data.get("data", [])
    if not builds:
        raise RuntimeError(
            f"No build found for {version} ({build_number}). "
            "Wait for TestFlight processing to finish.")
    build = builds[0]
    state = build["attributes"].get("processingState")
    print(f"Build {build['id']} processingState={state}")
    if state != "VALID":
        raise RuntimeError(f"Build not processed yet (state={state})")
    asc.patch(f"/v1/appStoreVersions/{version_id}/relationships/build", {
        "type": "builds", "id": build["id"]})
    print(f"Attached build {build['id']} to version {version_id}")


def copy_localizations(asc, app_id, version_id):
    # Source: the most recent previous version that has localizations.
    data = asc.get(f"/v1/apps/{app_id}/appStoreVersions",
                   params={"filter[platform]": "IOS",
                           "sort": "-createdDate", "limit": 5})
    src_id = None
    for v in data.get("data", []):
        if v["id"] == version_id:
            continue
        locs = asc.get(
            f"/v1/appStoreVersions/{v['id']}/appStoreVersionLocalizations")
        if locs.get("data"):
            src_id = v["id"]
            break
    if not src_id:
        print("WARNING: no previous version with localizations — "
              "listing text may be empty")
        return
    src_locs = asc.get(
        f"/v1/appStoreVersions/{src_id}/appStoreVersionLocalizations")
    existing = asc.get(
        f"/v1/appStoreVersions/{version_id}/appStoreVersionLocalizations")
    existing_locales = {l["attributes"]["locale"]: l["id"]
                        for l in existing.get("data", [])}
    copy_fields = ["description", "keywords", "supportUrl", "marketingUrl",
                   "promotionalText"]
    for loc in src_locs.get("data", []):
        a = loc["attributes"]
        locale = a["locale"]
        attrs = {f: a.get(f) for f in copy_fields if a.get(f)}
        attrs["locale"] = locale
        attrs["whatsNew"] = WHATS_NEW.get(locale, WHATS_NEW["en-US"])
        if locale in existing_locales:
            loc_id = existing_locales[locale]
            asc.patch(f"/v1/appStoreVersionLocalizations/{loc_id}", {
                "type": "appStoreVersionLocalizations",
                "id": loc_id, "attributes": attrs})
            print(f"Updated localization {locale}")
        else:
            try:
                asc.post("/v1/appStoreVersionLocalizations", {
                    "type": "appStoreVersionLocalizations",
                    "attributes": attrs,
                    "relationships": {"appStoreVersion": {
                        "data": {"type": "appStoreVersions",
                                 "id": version_id}}},
                })
                print(f"Created localization {locale}")
            except RuntimeError as e:
                print(f"WARNING: could not create localization {locale}: {e}")


def submit_for_review(asc, app_id, version_id):
    # Reuse an open submission for this app if one exists.
    data = asc.get("/v1/reviewSubmissions",
                   params={"filter[app]": app_id,
                           "filter[platform]": "IOS"})
    submission = None
    for s in data.get("data", []):
        if s["attributes"]["state"] == "WAITING_FOR_REVIEW":
            print(f"App already has a submission in review: {s['id']}")
            return
    # Find a non-complete submission we can add to.
    data = asc.get("/v1/reviewSubmissions",
                   params={"filter[app]": app_id,
                           "filter[platform]": "IOS",
                           "sort": "-submittedDate"})
    for s in data.get("data", []):
        if s["attributes"]["state"] not in ("COMPLETE", "CANCELING"):
            submission = s["id"]
            break
    if not submission:
        data = asc.post("/v1/reviewSubmissions", {
            "type": "reviewSubmissions",
            "attributes": {"platform": "IOS"},
            "relationships": {"app": {"data": {"type": "apps", "id": app_id}}},
        })
        submission = data["data"]["id"]
        print(f"Created reviewSubmission {submission}")

    data = asc.post("/v1/reviewSubmissionItems", {
        "type": "reviewSubmissionItems",
        "relationships": {
            "appStoreVersion": {"data": {"type": "appStoreVersions",
                                        "id": version_id}},
            "reviewSubmission": {"data": {"type": "reviewSubmissions",
                                         "id": submission}},
        },
    })
    item = data["data"]["id"]
    print(f"Added reviewSubmissionItem {item}")

    # Mark submitted.
    asc.patch(f"/v1/reviewSubmissions/{submission}", {
        "type": "reviewSubmissions",
        "id": submission,
        "attributes": {"submitted": True},
    })
    state = asc.get(f"/v1/reviewSubmissions/{submission}")
    print(f"Submission {submission} state="
          f"{state['data']['attributes']['state']}")


def main():
    bundle_id = os.environ["BUNDLE_ID"]
    version = os.environ["VERSION"]
    build_number = os.environ["BUILD_NUMBER"]
    asc = ASC()
    app_id = find_app(asc, bundle_id)
    print(f"App {bundle_id} -> {app_id}")
    version_id = find_or_create_version(asc, app_id, version)
    if not version_id:
        raise RuntimeError(f"Version {version} not in an editable state")
    attach_build(asc, app_id, version, build_number, version_id)
    copy_localizations(asc, app_id, version_id)
    submit_for_review(asc, app_id, version_id)
    print("DONE — submitted for App Store review")


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as e:
        print(f"FAILED: {e}")
        sys.exit(1)
