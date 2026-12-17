(function () {
  "use strict";
  var config = window.NG_V8_CONFIG || {};
  var localPreview = config.localPreview === true && window.location.hostname === "127.0.0.1";
  var widgetId;
  var token = "";
  var loading;
  var requestId;

  function status(message) {
    var el = document.getElementById("enquiry-status");
    if (el) {
      el.textContent = message || "";
      el.hidden = !message;
    }
  }

  function show() {
    if (localPreview) {
      status("Local preview. Test enquiries stay in memory and no emails are sent.");
      return;
    }
    if (!config.siteKey || !config.endpoint) {
      status("Preview only. This form is not connected and will not send an enquiry.");
      return;
    }
    var wrap = document.getElementById("challenge-wrap");
    if (wrap) wrap.hidden = false;
    if (!loading) {
      loading = new Promise(function (resolve, reject) {
        if (window.turnstile) { resolve(); return; }
        var script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.onload = resolve;
        script.onerror = function () { loading = null; reject(new Error("Verification could not load. Please try again.")); };
        document.head.appendChild(script);
      });
    }
    loading.then(function () {
      if (widgetId !== undefined) return;
      widgetId = window.turnstile.render("#enquiry-challenge", {
        sitekey: config.siteKey,
        callback: function (value) { token = value; status(""); },
        "expired-callback": function () { token = ""; },
        "error-callback": function () { token = ""; status("Verification failed. Please try again."); }
      });
    }).catch(function (err) { status(err.message); });
  }

  function newId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    if (!window.crypto || !window.crypto.getRandomValues) throw new Error("Secure submission is unavailable in this browser.");
    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    var hex = Array.from(bytes, function (b) { return b.toString(16).padStart(2, "0"); }).join("");
    return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
  }

  async function submit(form) {
    if (!localPreview && (!config.siteKey || !config.endpoint)) throw new Error("Preview only. Your enquiry was not sent.");
    if (localPreview) token = "local-preview";
    if (!token) { show(); throw new Error("Please complete the verification before sending."); }
    if (!requestId) requestId = newId();
    var fields = Object.fromEntries(new FormData(form).entries());
    var attribution = {};
    var params = new URLSearchParams(window.location.search);
    ["gclid", "gbraid", "wbraid", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"].forEach(function (key) {
      if (params.has(key)) attribution[key] = params.get(key);
    });
    status("Sending your enquiry...");
    try {
      var response = await fetch(config.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ request_id: requestId, token: token, fields: fields, attribution: attribution })
      });
      var result = await response.json().catch(function () { return {}; });
      if (!response.ok || !result.ok) throw new Error("Submission failed");
    } catch {
      token = "";
      if (!localPreview && window.turnstile && widgetId !== undefined) window.turnstile.reset(widgetId);
      throw new Error("Your enquiry could not be sent. Please verify again and try again.");
    }
    status("");
    return requestId;
  }

  document.addEventListener("input", function (event) {
    if (event.target.form && event.target.form.id === "project-form") requestId = null;
  });
  window.NorthgateEnquiry = { show: show, submit: submit, error: status, isLocalPreview: localPreview };
}());
