// Google Analytics 4, loaded only after the visitor accepts.
// The measurement ID comes from params.gaMeasurementId (partials/analytics.html).
(function () {
  "use strict";
  var KEY = "analytics-consent";
  var SIX_MONTHS_S = 180 * 24 * 60 * 60; // then the choice expires and we ask again
  var banner = document.getElementById("consent");
  var id = banner.dataset.gaId;
  var loaded = false;
  var opener = null;

  function readChoice() {
    try {
      var saved = JSON.parse(localStorage.getItem(KEY));
      var fresh = saved && Date.now() - saved.at < SIX_MONTHS_S * 1000;
      return fresh ? saved.choice : null;
    } catch (e) {
      return null; // storage blocked or unreadable: treat as "not chosen yet"
    }
  }

  function saveChoice(choice) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ choice: choice, at: Date.now() }));
    } catch (e) { /* storage blocked: the choice lasts for this page only */ }
  }

  function start() {
    window["ga-disable-" + id] = false;
    if (loaded) return;
    loaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("consent", "default", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
    window.gtag("js", new Date());
    window.gtag("config", id, { cookie_expires: SIX_MONTHS_S, cookie_update: false });
    var script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
    document.head.appendChild(script);
  }

  function stop() {
    window["ga-disable-" + id] = true;
    var labels = location.hostname.split(".");
    document.cookie.split("; ").forEach(function (pair) {
      var name = pair.split("=")[0];
      if (!/^_ga(_|$)/.test(name)) return;
      var expired = name + "=; path=/; max-age=0";
      document.cookie = expired;
      // GA sets its cookies on the parent domain: expire them at every level.
      labels.forEach(function (_, i) {
        document.cookie = expired + "; domain=." + labels.slice(i).join(".");
      });
    });
  }

  document.addEventListener("click", function (event) {
    var settings = event.target.closest("[data-consent-open]");
    if (settings) {
      opener = settings;
      banner.hidden = false;
      banner.focus();
      return;
    }
    var button = event.target.closest("[data-consent]");
    if (!button) return;
    var choice = button.dataset.consent;
    saveChoice(choice);
    if (choice === "granted") start(); else stop();
    banner.hidden = true;
    if (opener) opener.focus();
    opener = null;
  });

  var choice = readChoice();
  if (choice === "granted") start();
  else if (choice !== "denied") banner.hidden = false;
})();
