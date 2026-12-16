"""Checks for the Headwaters static site. Standard library only.

Run from the repo root:  python3 -m unittest discover -s tests -v
"""
import os
import re
import struct
import subprocess
import unittest
from html.parser import HTMLParser
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = ["index.html", "privacy.html", "ai-readiness.html"]
SITE_URL = "https://headwatersadvisorymn.com/"
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link",
        "meta", "source", "track", "wbr"}
# Elements whose end tag the HTML spec lets you leave out.
OPTIONAL_END = {"p", "li", "dt", "dd", "option", "tr", "td", "th", "thead",
                "tbody", "tfoot", "colgroup", "optgroup", "rt", "rp"}
SVG_SELF_CLOSING = {"path", "circle", "rect", "line", "polyline", "polygon",
                    "ellipse", "use", "stop"}


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.elements = []   # (tag, attrs dict, line)
        self.errors = []
        self.stack = []
        self.ids = {}
        self.title = ""
        self._in_title = False
        self.doctype = None

    def handle_decl(self, decl):
        self.doctype = decl

    def _record(self, tag, attrs):
        a = dict(attrs)
        line = self.getpos()[0]
        self.elements.append((tag, a, line))
        if "id" in a:
            if a["id"] in self.ids:
                self.errors.append(f"line {line}: duplicate id '{a['id']}'")
            self.ids[a["id"]] = line
        return a

    def handle_starttag(self, tag, attrs):
        self._record(tag, attrs)
        if tag == "title":
            self._in_title = True
        if tag not in VOID:
            self.stack.append((tag, self.getpos()[0]))

    def handle_startendtag(self, tag, attrs):
        self._record(tag, attrs)
        if tag not in VOID and tag not in SVG_SELF_CLOSING:
            self.errors.append(f"line {self.getpos()[0]}: <{tag}/> is not a void element")

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        if tag in VOID:
            return
        while self.stack and self.stack[-1][0] != tag and self.stack[-1][0] in OPTIONAL_END:
            self.stack.pop()
        if self.stack and self.stack[-1][0] == tag:
            self.stack.pop()
        else:
            open_tag = self.stack[-1] if self.stack else None
            self.errors.append(
                f"line {self.getpos()[0]}: unexpected </{tag}>"
                + (f" (open <{open_tag[0]}> from line {open_tag[1]})" if open_tag else ""))

    def handle_data(self, data):
        if self._in_title:
            self.title += data

    def close(self):
        super().close()
        for tag, line in self.stack:
            if tag not in OPTIONAL_END and tag not in ("html", "body", "head"):
                self.errors.append(f"line {line}: <{tag}> never closed")

    def find(self, tag, **attrs):
        return [a for t, a, _ in self.elements if t == tag and
                all(a.get(k.replace("_", "-")) == v for k, v in attrs.items())]


def parse(name):
    p = Page()
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        p.feed(f.read())
    p.close()
    return p


def local_target(ref):
    """Return the local file path a reference points to, or None if external."""
    u = urlparse(ref)
    if u.scheme in ("mailto", "tel", "data", "javascript"):
        return None
    if u.scheme in ("http", "https"):
        if not ref.startswith(SITE_URL):
            return None
        path = u.path.lstrip("/") or "index.html"
    else:
        path = u.path
        if not path:
            return None
    return os.path.join(ROOT, path)


class TestMarkup(unittest.TestCase):
    def test_pages_are_well_formed(self):
        for name in PAGES:
            with self.subTest(page=name):
                p = parse(name)
                self.assertEqual((p.doctype or "").lower(), "doctype html")
                self.assertEqual(p.errors, [])

    def test_head_basics(self):
        for name in PAGES:
            with self.subTest(page=name):
                p = parse(name)
                self.assertTrue(p.find("html") and p.find("html")[0].get("lang"), "missing <html lang>")
                self.assertTrue(p.find("meta", charset="utf-8"), "missing charset")
                self.assertTrue(p.find("meta", name="viewport"), "missing viewport")
                self.assertTrue(p.title.strip(), "missing <title>")
                desc = p.find("meta", name="description")
                self.assertTrue(desc and desc[0].get("content"), "missing meta description")
                self.assertTrue(p.find("link", rel="canonical"), "missing canonical link")
                self.assertTrue(p.find("link", rel="icon"), "missing favicon")

    def test_images_have_alt(self):
        for name in PAGES:
            for a in parse(name).find("img"):
                with self.subTest(page=name, src=a.get("src")):
                    self.assertIn("alt", a)


class TestSocialPreview(unittest.TestCase):
    def test_open_graph_and_twitter_tags(self):
        p = parse("index.html")
        props = {a.get("property"): a.get("content") for a in p.find("meta") if a.get("property")}
        names = {a.get("name"): a.get("content") for a in p.find("meta") if a.get("name")}
        for key in ("og:type", "og:title", "og:description", "og:url", "og:image"):
            self.assertTrue(props.get(key), f"missing {key}")
        for key in ("twitter:card", "twitter:title", "twitter:image"):
            self.assertTrue(names.get(key), f"missing {key}")
        self.assertTrue(props["og:image"].startswith("https://"), "og:image must be absolute")

    def test_og_image_matches_declared_size(self):
        p = parse("index.html")
        props = {a.get("property"): a.get("content") for a in p.find("meta") if a.get("property")}
        path = local_target(props["og:image"])
        self.assertTrue(os.path.isfile(path), f"{path} missing")
        with open(path, "rb") as f:
            head = f.read(24)
        self.assertEqual(head[:8], b"\x89PNG\r\n\x1a\n", "og image is not a PNG")
        w, h = struct.unpack(">II", head[16:24])
        self.assertEqual((str(w), str(h)), (props.get("og:image:width"), props.get("og:image:height")))


class TestContactForm(unittest.TestCase):
    """The form posts to the Azure function at /api/contact (api/src/lib/contact.js)."""

    def setUp(self):
        self.page = parse("index.html")
        forms = self.page.find("form", name="contact")
        self.assertEqual(len(forms), 1, "expected exactly one form named 'contact'")
        self.form = forms[0]

    def test_posts_to_azure_function(self):
        self.assertEqual(self.form.get("method", "").upper(), "POST")
        self.assertEqual(self.form.get("action"), "/api/contact")

    def test_no_netlify_form_markup_left(self):
        self.assertNotIn("data-netlify", self.form)
        self.assertNotIn("netlify-honeypot", self.form)
        self.assertFalse(self.page.find("input", name="form-name"))

    def test_has_live_status_message(self):
        status = self.page.find("p", **{"class": "form-status"})
        self.assertEqual(len(status), 1)
        self.assertEqual(status[0].get("role"), "status")

    def test_honeypot_field_exists(self):
        self.assertTrue(self.page.find("input", name="bot-field"))

    def test_expected_fields(self):
        fields = {a.get("name"): a for t, a, _ in self.page.elements
                  if t in ("input", "textarea", "select") and a.get("name")}
        for name in ("name", "email", "message"):
            self.assertIn(name, fields)
            self.assertIn("required", fields[name], f"{name} should be required")
        self.assertEqual(fields["email"].get("type"), "email")
        self.assertEqual(fields["phone"].get("type"), "tel")
        self.assertNotIn("required", fields["phone"], "phone should be optional")
        self.assertTrue(self.page.find("button", type="submit"))


class TestLinksAndAssets(unittest.TestCase):
    def test_local_references_resolve(self):
        for name in PAGES:
            p = parse(name)
            for tag, a, line in p.elements:
                for attr in ("href", "src"):
                    ref = a.get(attr)
                    if not ref or ref.startswith("#"):
                        continue
                    target = local_target(ref)
                    if target is None:
                        continue
                    with self.subTest(page=name, ref=ref, line=line):
                        self.assertTrue(os.path.isfile(target), f"{ref} not found")
                        frag = urlparse(ref).fragment
                        if frag and target.endswith(".html"):
                            self.assertIn(frag, parse(os.path.relpath(target, ROOT)).ids)

    def test_in_page_anchors_exist(self):
        for name in PAGES:
            p = parse(name)
            for tag, a, line in p.elements:
                ref = a.get("href", "")
                if ref.startswith("#") and len(ref) > 1:
                    with self.subTest(page=name, ref=ref, line=line):
                        self.assertIn(ref[1:], p.ids)

    def test_external_new_tab_links_are_safe(self):
        for name in PAGES:
            for a in parse(name).find("a", target="_blank"):
                with self.subTest(page=name, href=a.get("href")):
                    self.assertIn("noopener", a.get("rel", ""))

    def test_https_only(self):
        for name in PAGES:
            with open(os.path.join(ROOT, name), encoding="utf-8") as f:
                insecure = re.findall(r'(?:href|src)="(http://[^"]+)"', f.read())
            with self.subTest(page=name):
                self.assertEqual(insecure, [])


BOOKING_HOST = "bookings.cloud.microsoft"
EMPLOYERS = ["Target", "Gander Mountain", "Bellacor", "UnitedHealth", "UnitedHealthcare", "UMR",
             "Optum", "Illumina"]


def page_text(name):
    """Visible text and attribute values of a page, without tags."""
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        html = f.read()
    html = re.sub(r"<(script|style)\b.*?</\1>", " ", html, flags=re.S)
    attrs = " ".join(re.findall(r'(?:alt|content|title|aria-label)="([^"]*)"', html))
    return re.sub(r"<[^>]+>", " ", html) + " " + attrs


def booking_links(page):
    return [a for a in page.find("a") if urlparse(a.get("href", "")).hostname == BOOKING_HOST]


class TestPositioning(unittest.TestCase):
    """Content rules for the fractional CIO homepage (openspec public-homepage)."""

    def test_no_employer_names_on_public_pages(self):
        for name in PAGES:
            text = page_text(name)
            for employer in EMPLOYERS:
                with self.subTest(page=name, employer=employer):
                    self.assertIsNone(re.search(rf"\b{re.escape(employer)}\b", text))

    def test_title_names_fractional_technology_leadership(self):
        self.assertIn("Fractional Technology Leadership", parse("index.html").title)

    def test_one_typeface_and_no_italics(self):
        for name in PAGES + ["site.css"]:
            with open(os.path.join(ROOT, name), encoding="utf-8") as f:
                src = f.read()
            with self.subTest(file=name):
                self.assertNotIn("Fraunces", src)
                self.assertNotIn("italic", src)
                self.assertNotIn("<em>", src)

    def test_required_sections_exist(self):
        ids = parse("index.html").ids
        for section in ("services", "how", "results", "about", "contact"):
            with self.subTest(section=section):
                self.assertIn(section, ids)

    def test_faq_section_is_gone(self):
        p = parse("index.html")
        self.assertNotIn("faq", p.ids)
        self.assertFalse(p.find("details"))
        for name in PAGES:
            with open(os.path.join(ROOT, name), encoding="utf-8") as f:
                html = f.read()
            with self.subTest(page=name):
                self.assertNotIn("#faq", html)
                self.assertNotIn("Common questions", html)

    def test_comparison_table_has_caption_and_headers(self):
        with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
            html = f.read()
        table = re.search(r"<table\b.*?</table>", html, flags=re.S)
        self.assertIsNotNone(table, "missing comparison table")
        self.assertIn("<caption", table.group(0))
        self.assertGreaterEqual(table.group(0).count("<th"), 9)

    def test_no_prices_in_services(self):
        with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
            html = f.read()
        services = re.search(r'<section id="services".*?</section>', html, flags=re.S).group(0)
        self.assertNotIn("$", re.sub(r"<[^>]+>", " ", services))

    def test_no_fee_amounts_on_homepage(self):
        text = page_text("index.html")
        fees = re.findall(r"\$[\d,.]+\s?[KkMB]?\s?(?:/\s?|per |a |an )?(?:month|monthly|mo|hour|hr|day|daily)\b", text)
        self.assertEqual(fees, [])
        self.assertIsNone(re.search(r"(?:from|starting at)\s+\$\d", text, flags=re.I))


class TestBooking(unittest.TestCase):
    def test_header_has_booking_link_on_every_page(self):
        for name in PAGES:
            with open(os.path.join(ROOT, name), encoding="utf-8") as f:
                header = re.search(r"<header\b.*?</header>", f.read(), flags=re.S).group(0)
            with self.subTest(page=name):
                self.assertIn(BOOKING_HOST, header)
                self.assertIn("Book a call", header)

    def test_homepage_has_several_booking_links(self):
        self.assertGreaterEqual(len(booking_links(parse("index.html"))), 4)

    def test_booking_links_share_one_url(self):
        hrefs = {a["href"] for name in PAGES for a in booking_links(parse(name))}
        self.assertEqual(len(hrefs), 1, hrefs)

    def test_booking_links_open_safely(self):
        for name in PAGES:
            for a in booking_links(parse(name)):
                with self.subTest(page=name, href=a.get("href")):
                    self.assertTrue(a["href"].startswith("https://"))
                    self.assertEqual(a.get("target"), "_blank")
                    self.assertIn("noopener", a.get("rel", ""))


class TestHeadshot(unittest.TestCase):
    def setUp(self):
        imgs = [a for a in parse("index.html").find("img") if "marty-otten" in a.get("src", "")]
        self.assertEqual(len(imgs), 1, "expected one headshot")
        self.img = imgs[0]

    def test_headshot_markup(self):
        self.assertIn("Marty Otten", self.img.get("alt", ""))
        self.assertTrue(self.img.get("width") and self.img.get("height"))
        self.assertEqual(self.img.get("loading"), "lazy")
        self.assertIn("srcset", self.img)

    def test_headshot_files_have_no_metadata(self):
        for name in ("marty-otten.jpg", "marty-otten-640.jpg"):
            with open(os.path.join(ROOT, name), "rb") as f:
                data = f.read()
            with self.subTest(file=name):
                self.assertEqual(data[:2], b"\xff\xd8", "not a JPEG")
                self.assertNotIn(b"Exif\x00\x00", data)
                self.assertNotIn(b"http://ns.adobe.com/xap", data)
                self.assertLess(len(data), 150_000)


class TestPrivacyNotice(unittest.TestCase):
    def test_lists_current_services(self):
        text = page_text("privacy.html")
        self.assertIn("Microsoft Bookings", text)
        self.assertIn("Cosmos DB", text)
        self.assertNotIn("Supabase", text)

    def test_covers_the_assessment(self):
        with open(os.path.join(ROOT, "privacy.html"), encoding="utf-8") as f:
            article = re.search(r"<article>.*?</article>", f.read(), flags=re.S).group(0)
        self.assertIn("AI readiness assessment", article)
        self.assertIn("answers", article)


class TestAssessmentPage(unittest.TestCase):
    """The AI readiness assessment (ai-readiness.html, /api/assessment)."""

    def test_every_page_links_to_it_in_the_header(self):
        for name in PAGES:
            with open(os.path.join(ROOT, name), encoding="utf-8") as f:
                header = re.search(r"<header\b.*?</header>", f.read(), flags=re.S).group(0)
            with self.subTest(page=name):
                self.assertIn('href="ai-readiness.html"', header)

    def test_loads_the_shared_model_and_page_script(self):
        srcs = [urlparse(a["src"]).path for a in parse("ai-readiness.html").find("script") if a.get("src")]
        self.assertIn("assessment-model.js", srcs)
        self.assertIn("ai-readiness.js", srcs)
        self.assertLess(srcs.index("assessment-model.js"), srcs.index("ai-readiness.js"))

    def test_report_form_has_honeypot_status_and_privacy_link(self):
        p = parse("ai-readiness.html")
        self.assertTrue(p.find("input", name="bot-field"))
        self.assertEqual(p.find("p", id="report-status")[0].get("role"), "status")
        self.assertTrue(p.find("a", href="privacy.html"))
        email = p.find("input", name="email")[0]
        self.assertEqual(email.get("type"), "email")

    def test_script_posts_to_the_assessment_function_only(self):
        with open(os.path.join(ROOT, "ai-readiness.js"), encoding="utf-8") as f:
            js = f.read()
        self.assertEqual(re.findall(r'fetch\("([^"]+)"', js), ["/api/assessment"])
        self.assertNotIn("innerHTML", js)

    def test_build_ships_the_model_as_a_real_file(self):
        subprocess.run([os.path.join(ROOT, "scripts", "build-site.sh")], check=True, capture_output=True)
        built = os.path.join(ROOT, "dist", "assessment-model.js")
        self.assertTrue(os.path.isfile(built))
        self.assertFalse(os.path.islink(built), "dist/ must hold a copy, not the repo's link")

AI_SDK = "https://js.monitor.azure.com/scripts/b/ai.3.4.8.gbl.min.js"


class TestAnalytics(unittest.TestCase):
    def test_public_pages_load_the_sdk_then_analytics(self):
        for name in PAGES:
            srcs = [a["src"] for a in parse(name).find("script") if a.get("src")]
            with self.subTest(page=name):
                self.assertIn(AI_SDK, srcs)
                self.assertIn("analytics.js", srcs)
                self.assertLess(srcs.index(AI_SDK), srcs.index("analytics.js"))
                for a in parse(name).find("script"):
                    if a.get("src") in (AI_SDK, "analytics.js"):
                        self.assertIn("defer", a)

    def test_private_pages_have_no_analytics(self):
        for name in ("403.html", os.path.join("crm", "index.html")):
            with open(os.path.join(ROOT, name), encoding="utf-8") as f:
                html = f.read()
            with self.subTest(page=name):
                self.assertNotIn("analytics.js", html)
                self.assertNotIn("js.monitor.azure.com", html)

    def test_cookieless_and_page_views_only(self):
        with open(os.path.join(ROOT, "analytics.js"), encoding="utf-8") as f:
            js = f.read()
        self.assertIn("InstrumentationKey=", js)
        self.assertIn("disableCookiesUsage: true", js)
        self.assertIn("isStorageUseDisabled: true", js)
        self.assertIn("enableSessionStorageBuffer: false", js)
        self.assertIn("trackPageView()", js)

    def test_privacy_notice_discloses_it(self):
        text = page_text("privacy.html")
        self.assertIn("Application Insights", text)
        self.assertNotIn("We don't use analytics", text)


if __name__ == "__main__":
    unittest.main()
