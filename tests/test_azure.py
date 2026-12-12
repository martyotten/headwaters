"""Checks for the Azure setup: infra/, scripts/azure/, staticwebapp.config.json
and the deploy workflow. Standard library only.

Run from the repo root:  python3 -m unittest discover -s tests -v
"""
import json
import os
import re
import subprocess
import tempfile
import shutil
import unittest


ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def read(*parts):
    with open(os.path.join(ROOT, *parts), encoding="utf-8") as f:
        return f.read()


def config():
    return json.loads(read("staticwebapp.config.json"))


def route_headers(route):
    for r in config().get("routes", []):
        if r.get("route") == route:
            return {k.lower(): v for k, v in r.get("headers", {}).items()}
    return {}


class TestStaticWebAppConfig(unittest.TestCase):
    def test_crm_csp_is_strict(self):
        csp = route_headers("/crm/*").get("content-security-policy", "")
        self.assertIn("frame-ancestors 'none'", csp)
        self.assertNotIn("unsafe-inline", csp)
        self.assertNotIn("unsafe-eval", csp)

    def test_functions_runtime_is_pinned(self):
        self.assertEqual(config().get("platform", {}).get("apiRuntime"), "node:20")

    def test_api_responses_are_not_cached(self):
        self.assertEqual(route_headers("/api/*").get("cache-control"), "no-store")

    def test_folder_urls_get_trailing_slash(self):
        # crm/index.html loads crm.css and app.js by relative path.
        self.assertEqual(config().get("trailingSlash"), "auto")


class TestInfra(unittest.TestCase):
    def test_static_web_app_is_free_plan(self):
        src = read("infra", "main.bicep")
        self.assertIn("Microsoft.Web/staticSites", src)
        self.assertRegex(src, r"sku:\s*\{\s*name:\s*'Free'\s*tier:\s*'Free'")

    def test_param_file_matches_scripts(self):
        params = read("infra", "main.bicepparam")
        cfg = read("scripts", "azure", "config.sh")
        site = re.search(r'SITE_NAME="([^"]+)"', cfg).group(1)
        self.assertIn(f"param siteName = '{site}'", params)
        loc = re.search(r'LOCATION="([^"]+)"', cfg).group(1)
        self.assertIn(f"param location = '{loc}'", params)

    def test_budget_alerts_past_one_dollar(self):
        src = read("infra", "budget.bicep")
        self.assertIn("targetScope = 'subscription'", src)
        self.assertRegex(src, r"param amount int = 2\b")
        self.assertRegex(src, r"threshold: 50\s+thresholdType: 'Actual'")

    def test_no_secrets_in_infra_or_scripts(self):
        pattern = re.compile(r"(AccountKey=|sb_secret_[A-Za-z0-9]{8,}|apiKey\s*[:=]\s*['\"][A-Za-z0-9]|-----BEGIN)")
        for folder in (("infra",), ("scripts",)):
            for dirpath, _, files in os.walk(os.path.join(ROOT, *folder)):
                for name in files:
                    path = os.path.join(dirpath, name)
                    with open(path, encoding="utf-8") as f:
                        with self.subTest(file=os.path.relpath(path, ROOT)):
                            self.assertIsNone(pattern.search(f.read()))

    def test_deploy_needs_explicit_preview_or_apply(self):
        src = read("scripts", "azure", "03-deploy.sh")
        self.assertIn("what-if", src)
        self.assertIn("--preview", src)
        self.assertIn("--apply", src)

    def test_scripts_stop_on_errors(self):
        folder = os.path.join(ROOT, "scripts", "azure")
        for name in sorted(os.listdir(folder)):
            if name.endswith(".sh") and name != "config.sh":
                with self.subTest(script=name):
                    self.assertIn("set -euo pipefail", read("scripts", "azure", name))
                    self.assertTrue(os.access(os.path.join(folder, name), os.X_OK))

    def test_database_key_is_read_from_azure_not_typed(self):
        src = read("scripts", "azure", "05-app-settings.sh")
        self.assertIn("az cosmosdb keys list", src)
        self.assertNotRegex(src, r"echo .*\$key")

    def test_supabase_key_is_prompted_hidden(self):
        src = read("scripts", "azure", "07-copy-from-supabase.sh")
        self.assertIn("read -r -s", src)

    def test_token_is_never_printed(self):
        src = read("scripts", "azure", "04-connect-github.sh")
        self.assertRegex(src, r"apiKey -o tsv \\\n\s*\| gh secret set")
        self.assertNotRegex(src, r"echo .*apiKey")


class TestCustomDomain(unittest.TestCase):
    """DNS stays at Netlify, so the email records are never touched by Azure."""

    def setUp(self):
        self.src = read("scripts", "azure", "08-custom-domain.sh")

    def test_uses_txt_validation_and_prints_records(self):
        self.assertIn("--validation-method dns-txt-token", self.src)
        self.assertIn('echo "  ALIAS  (bare domain)  $target"', self.src)
        self.assertIn('echo "  CNAME  www            $target"', self.src)

    def test_no_azure_dns_zone(self):
        self.assertFalse(os.path.exists(os.path.join(ROOT, "infra", "dns.bicep")))
        self.assertNotIn("az network dns", self.src)


class TestWorkflow(unittest.TestCase):
    def setUp(self):
        self.src = read(".github", "workflows", "azure-static-web-apps.yml")

    def test_token_comes_from_secret(self):
        for line in self.src.splitlines():
            if "azure_static_web_apps_api_token:" in line:
                self.assertIn("${{ secrets.AZURE_STATIC_WEB_APPS_API_TOKEN }}", line)

    def test_tests_run_before_deploy(self):
        self.assertLess(self.src.index("unittest discover"), self.src.index("static-web-apps-deploy"))

    def test_deploys_the_functions(self):
        self.assertIn("api_location: api", self.src)
        self.assertIn("npm ci --prefix api", self.src)
        self.assertLess(self.src.index("node --test"), self.src.index("static-web-apps-deploy"))

    def test_deploys_only_the_built_site(self):
        self.assertIn("scripts/build-site.sh", self.src)
        self.assertIn("app_location: dist", self.src)


class TestBuild(unittest.TestCase):
    def test_dist_holds_only_the_public_site(self):
        tmp = tempfile.mkdtemp()
        try:
            for item in os.listdir(ROOT):
                if item in (".git", "dist", "api", ".claude", ".agents", "node_modules"):
                    continue
                src = os.path.join(ROOT, item)
                (shutil.copytree if os.path.isdir(src) else shutil.copy2)(src, os.path.join(tmp, item))
            subprocess.run(["bash", os.path.join(tmp, "scripts", "build-site.sh")],
                           check=True, capture_output=True)
            dist = os.path.join(tmp, "dist")
            top = set(os.listdir(dist))
            for must in ("index.html", "privacy.html", "staticwebapp.config.json", "crm"):
                self.assertIn(must, top)
            for never in ("tests", "infra", "scripts", "api", ".github", ".claude", "openspec"):
                self.assertNotIn(never, top)
            self.assertTrue(os.path.isfile(os.path.join(dist, "crm", "index.html")))
            # Every local file the public pages load must be in dist/.
            for page in ("index.html", "privacy.html"):
                with open(os.path.join(dist, page), encoding="utf-8") as f:
                    html = f.read()
                refs = set(re.findall(r'(?:src|href)="([^"#?:]+\.(?:jpg|jpeg|png|svg|webp|css|js))"', html))
                refs |= {u.split()[0] for s in re.findall(r'srcset="([^"]+)"', html) for u in s.split(",")}
                for ref in refs:
                    with self.subTest(page=page, ref=ref):
                        self.assertTrue(os.path.isfile(os.path.join(dist, ref)), f"{ref} missing from dist/")
        finally:
            shutil.rmtree(tmp)


if __name__ == "__main__":
    unittest.main()
