"""Checks for the private CRM: the page (crm/), who may reach it, and its
database. Standard library only.

The repo is public, so these guard the things that keep contact data private:
no secret keys anywhere, the owner role on every CRM route, every record
filed under its owner, and the page kept out of search engines.
"""
import json
import os
import re
import unittest

from test_site import ROOT, parse

CRM = os.path.join(ROOT, "crm")


def read(*parts):
    with open(os.path.join(ROOT, *parts), encoding="utf-8") as f:
        return f.read()


def swa_config():
    return json.loads(read("staticwebapp.config.json"))


def route(path):
    for r in swa_config().get("routes", []):
        if r.get("route") == path:
            return r
    return {}


class TestCrmPage(unittest.TestCase):
    def setUp(self):
        self.page = parse(os.path.join("crm", "index.html"))

    def test_well_formed(self):
        self.assertEqual((self.page.doctype or "").lower(), "doctype html")
        self.assertEqual(self.page.errors, [])
        self.assertTrue(self.page.title.strip())

    def test_kept_out_of_search_engines(self):
        robots = self.page.find("meta", name="robots")
        self.assertTrue(robots and "noindex" in robots[0].get("content", ""))

    def test_not_linked_from_public_pages(self):
        for name in ("index.html", "privacy.html"):
            with self.subTest(page=name):
                self.assertNotIn("/crm", read(name))

    def test_assets_exist_and_scripts_are_local(self):
        for tag, a, _ in self.page.elements:
            ref = a.get("src") or (a.get("href") if tag == "link" else None)
            if not ref:
                continue
            with self.subTest(ref=ref):
                self.assertTrue(ref.startswith("/"), "use local, root-relative assets so the CSP allows them")
                self.assertTrue(os.path.isfile(os.path.join(ROOT, ref.lstrip("/"))), f"{ref} not found")

    def test_no_third_party_database_library(self):
        html = read("crm", "index.html")
        self.assertNotIn("supabase", html.lower())
        self.assertIn('src="/crm/db.js"', html)

    def test_no_inline_scripts_or_styles(self):
        # The CSP allows only same-origin scripts and styles.
        html = read("crm", "index.html")
        self.assertIsNone(re.search(r"<script(?![^>]*\bsrc=)[^>]*>", html), "inline <script> would be blocked")
        self.assertNotIn("<style", html)
        self.assertIsNone(re.search(r'\sstyle="', html))
        self.assertIsNone(re.search(r'\son[a-z]+="', html), "inline event handlers would be blocked")

    def test_app_never_injects_html(self):
        for name in ("app.js", "db.js", "jobs.js"):
            js = read("crm", name)
            for pattern in ("innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "eval("):
                with self.subTest(file=name, pattern=pattern):
                    self.assertNotIn(pattern, js)

    def test_signs_in_with_microsoft(self):
        js = read("crm", "app.js")
        self.assertIn("/.auth/login/aad", js)
        self.assertIn("/.auth/me", js)
        self.assertIn('userRoles.includes("owner")', js)


class TestAccess(unittest.TestCase):
    def test_crm_routes_need_the_owner_role(self):
        for path in ("/crm", "/crm/*", "/api/crm/*"):
            with self.subTest(path=path):
                self.assertEqual(route(path).get("allowedRoles"), ["owner"])

    def test_owner_rule_comes_before_the_general_api_rule(self):
        paths = [r["route"] for r in swa_config()["routes"]]
        self.assertLess(paths.index("/api/crm/*"), paths.index("/api/*"))

    def test_only_microsoft_sign_in(self):
        self.assertEqual(route("/.auth/login/github").get("statusCode"), 404)

    def test_signed_out_visitors_go_to_microsoft_sign_in(self):
        override = swa_config()["responseOverrides"]["401"]
        self.assertTrue(override["redirect"].startswith("/.auth/login/aad"))

    def test_crm_pages_have_private_headers(self):
        for path in ("/crm", "/crm/*"):
            h = {k.lower(): v for k, v in route(path).get("headers", {}).items()}
            with self.subTest(path=path):
                self.assertIn("noindex", h.get("x-robots-tag", ""))
                self.assertEqual(h.get("cache-control"), "no-store")
                csp = h.get("content-security-policy", "")
                self.assertIn("script-src 'self'", csp)
                self.assertIn("connect-src 'self';", csp)  # the page talks only to its own API
                self.assertIn("frame-ancestors 'none'", csp)
                self.assertNotIn("unsafe-inline", csp)
                self.assertNotIn("unsafe-eval", csp)

    def test_api_checks_the_role_itself_too(self):
        src = read("api", "src", "lib", "crm-api.js")
        self.assertIn("requireOwner(request)", src)
        self.assertIn('OWNER_ROLE = "owner"', read("api", "src", "lib", "auth.js"))


class TestNoSecrets(unittest.TestCase):
    def test_no_keys_in_page_api_or_scripts(self):
        patterns = [r"sb_secret_[A-Za-z0-9_-]{8,}", r"AccountKey=[A-Za-z0-9+/=]{20,}",
                    r"COSMOS_KEY\s*[=:]\s*['\"][A-Za-z0-9+/=]{20,}"]
        for top in ("crm", os.path.join("api", "src"), "scripts", "infra"):
            for dirpath, _, files in os.walk(os.path.join(ROOT, top)):
                for name in files:
                    text = read(os.path.relpath(os.path.join(dirpath, name), ROOT))
                    for p in patterns:
                        with self.subTest(file=name, pattern=p):
                            self.assertIsNone(re.search(p, text))

    def test_database_settings_come_from_the_environment(self):
        for name in ("crm-api.js", "contact.js"):
            src = read("api", "src", "lib", name)
            with self.subTest(file=name):
                self.assertIn("process.env", src)


class TestDatabase(unittest.TestCase):
    def setUp(self):
        self.bicep = read("infra", "database.bicep")
        self.schema = read("api", "src", "lib", "crm-schema.js")

    def test_containers_match_the_schema(self):
        block = re.search(r"param crmContainers array = \[(.*?)\]", self.bicep, re.S).group(1)
        containers = sorted(re.findall(r"'(\w+)'", block))
        schemas = sorted(re.findall(r"^  (\w+): \{\n    fields:", self.schema, re.M))
        self.assertEqual(containers, schemas)
        self.assertEqual(containers, ["actions", "application_events", "applications",
                                      "contacts", "followups", "resumes"])

    def test_every_record_is_partitioned_by_owner(self):
        self.assertIn("'/owner_id'", self.bicep)

    def test_free_tier_and_hard_throughput_cap(self):
        self.assertIn("enableFreeTier: true", self.bicep)
        self.assertRegex(self.bicep, r"totalThroughputLimit: 1000\b")
        self.assertRegex(self.bicep, r"throughput: 1000\b")

    def test_used_resume_versions_cannot_be_deleted(self):
        self.assertRegex(self.schema, r'collection: "applications", field: "resume_id", rule: "restrict"')


class TestNoPersonalDataCommitted(unittest.TestCase):
    def test_no_resume_files_in_repo(self):
        skip = {".git", "node_modules", ".agents", ".claude"}
        for dirpath, dirs, files in os.walk(ROOT):
            dirs[:] = [d for d in dirs if d not in skip]
            for name in files:
                with self.subTest(file=name):
                    self.assertNotRegex(name.lower(), r"\.(pdf|docx?|rtf|odt|pages)$",
                                        "resume-like files must not be committed; the site is public")


if __name__ == "__main__":
    unittest.main()
