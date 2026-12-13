// Phone-size menu toggle for the public pages.
(function () {
  var toggle = document.querySelector(".menu-toggle");
  var menu = document.getElementById("site-menu");
  if (!toggle || !menu) return;

  function setOpen(open) {
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    menu.classList.toggle("open", open);
  }

  toggle.addEventListener("click", function () {
    setOpen(toggle.getAttribute("aria-expanded") !== "true");
  });
  menu.addEventListener("click", function (e) {
    if (e.target.closest("a")) setOpen(false);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      toggle.focus();
    }
  });
  window.matchMedia("(min-width: 1000.02px)").addEventListener("change", function (mq) {
    if (mq.matches) setOpen(false);
  });
})();

// Contact form: send it in the background and show the result in place.
// Without JavaScript the form still posts to /api/contact, which redirects
// back here with ?sent=1 (or ?sent=0) so the same message can be shown.
(function () {
  var form = document.querySelector('form[name="contact"]');
  if (!form) return;
  var status = form.querySelector(".form-status");
  var button = form.querySelector('button[type="submit"]');
  var FALLBACK = "Sorry, something went wrong sending your message. Please email marty@headwatersadvisorymn.com instead.";

  function show(message, ok) {
    if (!status) return;
    status.textContent = message;
    status.classList.toggle("error", !ok);
    status.hidden = false;
  }

  var sent = new URLSearchParams(window.location.search).get("sent");
  if (sent === "1") show("Thanks, your message is on its way. We'll reply within two business days.", true);
  if (sent === "0") show(FALLBACK, false);

  form.addEventListener("submit", function (e) {
    if (!window.fetch || !window.URLSearchParams || !window.FormData) return; // let the browser post it
    e.preventDefault();
    button.disabled = true;
    show("Sending…", true);
    fetch(form.action, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(new FormData(form)).toString()
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (res.ok && data.ok) {
            form.reset();
            show(data.message || "Thanks, your message is on its way.", true);
          } else {
            show(data.message || FALLBACK, false);
          }
        });
      })
      .catch(function () { show(FALLBACK, false); })
      .then(function () { button.disabled = false; });
  });
})();
