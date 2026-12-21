(function () {
  "use strict";
  var T = window.TERMS, ALLERGENS = T.ALLERGENS, REACTIONS = T.REACTIONS, SURGERIES = T.SURGERIES, IMPLANTS = T.IMPLANTS, CONDITIONS = T.CONDITIONS, MEDS = T.MEDS, THIN = T.THIN, GROUPS = T.GROUPS, LANGS = T.LANGS, LANGNAME = T.LANGNAME, L = T.L, REASONS = T.REASONS;
  var $ = function (s) { return document.querySelector(s); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var S = { user: null, cfg: { demoMode: true, accessMinutes: 30 }, page: "home", msg: "", err: "", busy: false, ptab: "profile",
    auth: null, profile: null, token: "", url: "", draft: null, scan: null, access: null, alerts: null, docs: null,
    grant: null, history: null, staff: null, audit: null, landing: null, pendingToken: "", signupRole: "patient", ctoken: "", creason: "" };
  var cam = null;
  function camStop() { if (cam) { clearInterval(cam.id); cam.stream.getTracks().forEach(function (t) { t.stop(); }); cam = null; } }
  var timer = null, WARN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M12 3 2 21h20L12 3z" stroke-linejoin="round"/><path d="M12 10v5M12 18v.5" stroke-linecap="round"/></svg>';
  var SRCLAB = { S: "Self-reported", F: "From uploaded file", A: "From ABHA" };

  /* ---------- helpers ---------- */
  function api(method, url, body) {
    var o = { method: method, headers: { "X-RC": "1" }, credentials: "same-origin" };
    if (body !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(url, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) {
          if (r.status === 401 && S.user) { S.user = null; S.msg = "You were signed out. Please sign in again."; go("signin"); }
          var e = new Error(j.error || "Something went wrong"); e.status = r.status; throw e;
        }
        return j;
      });
    });
  }
  function ist(t) { return t ? new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) + " IST" : ""; }
  function dur(s) { s = Math.max(0, Math.round(s)); return s < 60 ? s + " s" : Math.floor(s / 60) + " min" + (s % 60 ? " " + (s % 60) + " s" : ""); }
  function fmt(s) { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); }
  function find(list, c) { return list.filter(function (x) { return x.c === c; })[0] || { c: c, en: c }; }
  function sl(l) { return Object.prototype.hasOwnProperty.call(LANGNAME, l) ? l : "en"; }
  function lt(k, lang) { return lang && lang !== "en" && L[k] && L[k][lang] ? L[k][lang] : ""; }
  function dual(en, k, lang) { var x = lt(k, lang); return esc(en) + (x ? ' <span class="lt" lang="' + lang + '">/ ' + esc(x) + "</span>" : ""); }
  function bi(list, c, lang) { var x = find(list, c), loc = lang && lang !== "en" ? x[lang] : ""; return '<span class="bi"><b>' + esc(x.en) + "</b>" + (loc ? '<small lang="' + lang + '">' + esc(loc) + "</small>" : "") + "</span>"; }
  function sb(d, k) { var l = d.src && d.src[k]; return l && SRCLAB[l] ? '<span class="bsrc">' + SRCLAB[l] + "</span>" : ""; }
  function none(lang) { var x = lt("none", lang); return '<span class="none">None recorded on this pass' + (x ? ' <span lang="' + lang + '">/ ' + esc(x) + "</span>" : "") + "</span>"; }
  function opts(list, cur) { return list.map(function (x) { return '<option value="' + esc(x.c) + '"' + (x.c === cur ? " selected" : "") + ">" + esc(x.en) + "</option>"; }).join(""); }
  function spin(on) { S.busy = on; }
  function live(t) { var l = $("#live"); if (l) l.textContent = t; }

  /* ---------- QR ---------- */
  function qrSvg(url) {
    try {
      var q = new window.__qr.QRCode(-1, window.__qr.EC.M); q.addData(url); q.make();
      var n = q.getModuleCount(), m = 4, d = "";
      for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) d += "M" + (c + m) + " " + (r + m) + "h1v1h-1z";
      var t = n + 2 * m;
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + t + " " + t + '" shape-rendering="crispEdges"><rect width="' + t + '" height="' + t + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
    } catch (e) { return ""; }
  }

  /* ---------- emergency summary (what a doctor sees) ---------- */
  function flagsLoc(d, lang) {
    var f = [], l = function (k) { return lt(k, lang); };
    d.allergies.slice().sort(function (a, b) { return b[2] - a[2]; }).forEach(function (a) {
      if (a[2] === 3) f.push(["Severe allergy", find(ALLERGENS, a[0]).en + ": " + find(REACTIONS, a[1]).en, l("fSevere"), lang !== "en" ? (find(ALLERGENS, a[0])[lang] || "") + ": " + (find(REACTIONS, a[1])[lang] || "") : ""]);
    });
    var thin = d.meds.filter(function (m) { return THIN.indexOf(m) > -1; }), names = thin.map(function (m) { return find(MEDS, m).en; }).join(", ");
    if (thin.length) f.push(["Medication", "Takes a blood thinner (" + names + ")", l("fMed"), l("thin") ? l("thin") + " (" + names + ")" : ""]);
    if (d.meds.indexOf("INS") > -1) f.push(["Medication", "Takes insulin", l("fMed"), l("insulin")]);
    d.implants.forEach(function (i) { f.push(["Implanted device", find(IMPLANTS, i).en, l("fDev"), lang !== "en" ? (find(IMPLANTS, i)[lang] || "") : ""]); });
    if (d.conditions.indexOf("EPI") > -1) f.push(["Condition", "Epilepsy", l("fCond"), lang !== "en" ? find(CONDITIONS, "EPI")[lang] : ""]);
    return f;
  }
  function summaryHtml(d, o) {
    o = o || {};
    var lang = sl(d.lang), visitor = d.kind === "VS", admin = !!d.restricted;
    var fl = admin ? [] : flagsLoc(d, lang), allergies = d.allergies.slice().sort(function (a, b) { return b[2] - a[2]; });
    var sevName = { 3: "Severe", 2: "Moderate", 1: "Mild" }, sevMark = { 3: "▲ ", 2: "◆ ", 1: "● " };
    var contacts = '<div class="sblock wide"><h3>' + dual("Emergency contacts", "cont", lang) + '</h3><ul class="plist">' + d.contacts.map(function (x) { return "<li><span>" + esc(x[0]) + '</span><span class="mono">' + esc(x[1]) + "</span></li>"; }).join("") + "</ul></div>";
    var clinical =
      '<div class="flags"><h3 class="sr">Critical flags</h3>' + (fl.length ? "<ul>" + fl.map(function (x) { return "<li>" + WARN + '<span><span class="cat">' + esc(x[0].toUpperCase()) + "</span>" + esc(x[1]) + (x[3] ? '<small class="lt2" lang="' + lang + '">' + esc(x[3]) + "</small>" : "") + "</span></li>"; }).join("") + "</ul>" : '<span class="noflag">No critical flags recorded on this pass</span>') + "</div>" +
      '<div class="sgrid"><div class="sblock wide"><h3>' + dual("Allergies and reactions", "allergies", lang) + "</h3>" + (allergies.length ? "<table><thead><tr><th>" + dual("Substance", "sub", lang) + "</th><th>" + dual("Reaction", "react", lang) + "</th><th>" + dual("Severity", "sev", lang) + "</th></tr></thead><tbody>" + allergies.map(function (a) {
        var s = lt("s" + a[2], lang);
        return "<tr><td>" + bi(ALLERGENS, a[0], lang) + sb(d, "a:" + a[0]) + "</td><td>" + bi(REACTIONS, a[1], lang) + '</td><td><span class="sev s' + a[2] + '">' + sevMark[a[2]] + sevName[a[2]].toUpperCase() + (s ? " / " + esc(s.toUpperCase()) : "") + "</span></td></tr>";
      }).join("") + "</tbody></table>" : none(lang)) + "</div>" +
      '<div class="sblock"><h3>' + dual("Past surgeries", "surg", lang) + "</h3>" + (d.surgeries.length ? '<ul class="plist">' + d.surgeries.slice().sort(function (a, b) { return b[1] - a[1]; }).map(function (s2) { return "<li><span>" + bi(SURGERIES, s2[0], lang) + sb(d, "g:" + s2[0]) + '</span><span class="mono">' + (s2[1] ? esc(s2[1]) : "year unknown") + "</span></li>"; }).join("") + "</ul>" : none(lang)) + "</div>" +
      '<div class="sblock"><h3>' + dual("Implants and devices", "impl", lang) + "</h3>" + (d.implants.length ? '<ul class="plist">' + d.implants.map(function (c) { return "<li><span>" + bi(IMPLANTS, c, lang) + sb(d, "i:" + c) + "</span></li>"; }).join("") + "</ul>" : none(lang)) + "</div>" +
      '<div class="sblock"><h3>' + dual("Current medicines", "meds", lang) + "</h3>" + (d.meds.length ? '<ul class="plist">' + d.meds.map(function (c) { return "<li><span><b>" + esc(find(MEDS, c).en) + "</b>" + sb(d, "m:" + c) + "</span></li>"; }).join("") + "</ul>" : none(lang)) + "</div>" +
      '<div class="sblock"><h3>' + dual("Conditions", "cond", lang) + "</h3>" + (d.conditions.length ? '<ul class="plist">' + d.conditions.map(function (c) { return "<li><span>" + bi(CONDITIONS, c, lang) + sb(d, "c:" + c) + "</span></li>"; }).join("") + "</ul>" : none(lang)) + "</div>" + contacts + "</div>";
    var restricted = '<div class="sgrid"><div class="sblock wide"><div class="restricted">Clinical details are restricted to doctors and nurses. Ask a clinician to open this record.</div></div>' + contacts + "</div>";
    var ttl = admin ? "PATIENT IDENTITY" : "EMERGENCY SUMMARY" + (lt("title", lang) ? " / " + lt("title", lang) : "");
    return '<article class="sum" aria-label="Emergency summary for ' + esc(d.name) + '"><div class="sum-top"><span>' + esc(ttl) + "</span>" + (o.timer != null ? '<span class="timer" id="timer">Access ends in ' + fmt(o.timer) + "</span>" : "") + "</div>" +
      '<div class="sum-id"><div><div class="nm">' + esc(d.name) + ", " + esc(d.age) + '</div><div class="meta mono">' + esc(d.id) + (visitor ? " · Visitor Health Passport" : " · ABHA") + "</div></div>" + (admin ? "" : '<div class="bgbox"><span>BLOOD GROUP' + (lt("blood", lang) ? " / " + esc(lt("blood", lang)) : "") + "</span><b>" + esc(d.bg) + "</b></div>") + "</div>" +
      (admin ? restricted : clinical) +
      '<div class="sum-foot">' + (o.opener ? "<span>Opened by " + esc(o.opener) + "</span><span>Emergency contacts alerted</span>" : "<span>Preview of what verified staff see</span>") +
      (!admin && Object.keys(d.src || {}).length ? "<span>Marked items were added by the patient, not verified by a hospital</span>" : "") +
      (o.closeBtn ? '<button class="btn plain xs" type="button" data-act="grant-close">Close now</button>' : "") + "</div></article>";
  }

  /* ---------- navigation ---------- */
  function go(p) { S.page = p; S.err = ""; if (location.hash !== "#" + p) history.replaceState(null, "", (location.pathname.indexOf("/p/") === 0 ? "/" : location.pathname) + "#" + p); onPage(); render(); window.scrollTo(0, 0); }
  function onPage() {
    var u = S.user;
    if (S.page === "portal" && u && u.role === "patient" && !S.profile) loadPatient();
    if (S.page === "console" && u && S.staffRole()) loadHistory();
    if (S.page === "admin" && u && u.role === "admin") loadAdmin();
  }
  S.staffRole = function () { return S.user && ["doctor", "nurse", "desk"].indexOf(S.user.role) > -1; };
  function homeFor(u) { return u.role === "patient" ? "portal" : u.role === "admin" ? "admin" : "console"; }

  function nav() {
    var u = S.user, items = [["home", "Home"], ["howto", "How it works"], ["privacy", "Privacy"]];
    if (!u) items.push(["signup", "Sign up"], ["signin", "Sign in"]);
    else items.push([homeFor(u), u.role === "patient" ? "My record" : u.role === "admin" ? "Admin" : "Staff console"]);
    var h = items.map(function (x) { return '<a href="#' + x[0] + '" data-go="' + x[0] + '"' + (S.page === x[0] ? ' aria-current="page"' : "") + ">" + x[1] + "</a>"; }).join("");
    if (u) h += '<a href="#" class="signout" data-act="logout">Sign out (' + esc(u.name || u.email) + ")</a>";
    $("#nav").innerHTML = h;
  }

  /* ---------- pages ---------- */
  function msgBox() { return (S.msg ? '<div class="status ok" role="status">' + esc(S.msg) + "</div>" : "") + (S.err ? '<div class="err" role="alert">' + esc(S.err) + "</div>" : ""); }

  function pageHome() {
    return '<div class="page">' + msgBox() + '<section class="hero"><div class="copy"><h1>When a patient cannot speak, staff see the facts that matter.</h1><p class="lead">RED CODE gives verified doctors and nurses an emergency summary: allergies, reactions, past surgeries, implants and medicines. Nobody else can open it, and the patient sees every access.</p>' +
      '<div class="ctas"><a class="btn" href="#signup" data-go="signup">Create an account</a><a class="btn sec" href="#signin" data-go="signin">Sign in</a></div></div></section>' +
      '<div class="stats"><div class="stat"><b>Staff only</b><span>A QR code alone shows nothing.</span></div><div class="stat"><b>30 min</b><span>Break-glass access ends on its own.</span></div><div class="stat"><b>Every access</b><span>Who, which hospital, when, how long.</span></div><div class="stat"><b>Contacts alerted</b><span>Opens and closes, with no medical details.</span></div></div></div>';
  }
  function pageHowto() {
    return '<div class="page"><header><h1>How it works</h1></header><ol class="steps"><li><b>The patient creates a record</b><span>Allergies, reactions, surgeries, implants, medicines and emergency contacts. They can paste a medical report and review what it finds.</span></li>' +
      '<li><b>The patient wears the pass</b><span>A QR code or NFC wristband carries a random pass code. It holds no medical data.</span></li>' +
      '<li><b>Staff scan and break glass</b><span>A signed-in, admin-approved doctor or nurse enters a reason. The summary opens for 30 minutes.</span></li>' +
      '<li><b>The patient is told</b><span>The access history shows the person, role, hospital, time and duration. Emergency contacts get an alert.</span></li></ol>' +
      '<div class="box"><h3>Visitors from other countries</h3><p>A visitor enters the same facts. The sheet shows English first and the visitor\'s own language second (Hindi, French, German, Spanish or Italian).</p></div></div>';
  }
  function pagePrivacy() {
    return '<div class="page"><header><h1>Privacy and security</h1></header><div class="two"><div class="box"><h3>What is protected</h3><ul><li>Records are encrypted at rest (AES-256-GCM).</li><li>A pass code is random. It is not the person\'s name or ID.</li><li>Staff accounts must be approved by a hospital admin.</li><li>Desk staff see identity and contacts only.</li><li>Every access is logged in a tamper-evident chain.</li></ul></div>' +
      '<div class="box"><h3>Your controls</h3><ul><li>See every access to your record.</li><li>Replace your pass code if a wristband is lost.</li><li>Download your data.</li><li>Delete your account and all data.</li></ul></div></div>' +
      '<p class="src">This is a student prototype. Use fictional data only. It has not had a clinical, legal or security review.</p></div>';
  }

  function otpBox() {
    var a = S.auth;
    return '<div class="login"><h3>Enter the 6-digit code</h3><p>We sent a one-time code to <b>' + esc(a.email) + "</b>. It expires in 5 minutes.</p>" +
      (S.cfg.demoMode && a.demoCode ? '<div class="inbox"><span>Demo inbox. In production this arrives by email or SMS.</span> <b class="code">' + esc(a.demoCode) + "</b></div>" : "") +
      (S.cfg.demoMode && a.hint ? '<div class="demo-note">' + esc(a.hint) + "</div>" : "") +
      '<div class="field"><label for="code">One-time code</label><input id="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" data-f="code"></div>' + msgBox() +
      '<div class="row"><button class="btn" type="button" data-act="verify">Verify</button><button class="btn plain" type="button" data-act="auth-back">Back</button></div></div>';
  }
  function pageSignin() {
    if (S.auth && S.auth.purpose === "login") return '<div class="page"><header><h1>Sign in</h1></header>' + otpBox() + "</div>";
    return '<div class="page"><header><h1>Sign in</h1><p class="lead">Patients, doctors, nurses, front-desk staff and hospital admins sign in with an email and a one-time code.</p></header><div class="login">' + msgBox() +
      '<div class="field"><label for="em">Email</label><input id="em" type="email" autocomplete="email" data-f="email" value="' + esc(S.draftEmail || "") + '"></div><button class="btn" type="button" data-act="otp-login">Send code</button>' +
      '<p class="src">New here? <a href="#signup" data-go="signup">Create an account</a>.</p>' + (S.cfg.demoMode ? '<p class="src">Demo hospital admin: <span class="mono">admin@redcode.demo</span></p>' : "") + "</div></div>";
  }
  function pageSignup() {
    if (S.auth && S.auth.purpose === "signup") return '<div class="page"><header><h1>Create an account</h1></header>' + otpBox() + "</div>";
    var r = S.signupRole, d = S.sdraft || {};
    var tabs = [["patient", "I am a patient"], ["staff", "I am medical staff"]].map(function (t) { return '<button type="button" class="tab" role="tab" data-act="role" data-v="' + t[0] + '" aria-selected="' + ((r === "patient") === (t[0] === "patient")) + '">' + t[1] + "</button>"; }).join("");
    var f = '<div class="grid2"><div class="field"><label for="sn">Full name</label><input id="sn" type="text" autocomplete="name" data-f="name" value="' + esc(d.name || "") + '"></div><div class="field"><label for="se">Email</label><input id="se" type="email" autocomplete="email" data-f="email" value="' + esc(d.email || "") + '"></div>' +
      '<div class="field"><label for="sp">Mobile number</label><input id="sp" type="text" autocomplete="tel" data-f="phone" value="' + esc(d.phone || "") + '"></div>';
    if (r === "patient") {
      f += '<div class="field"><label for="st">Where are you from?</label><select id="st" data-f="patientType"><option value="IN"' + (d.patientType !== "VS" ? " selected" : "") + '>India (ABHA user)</option><option value="VS"' + (d.patientType === "VS" ? " selected" : "") + '>Visitor from another country</option></select></div>' +
        '<div class="field"><label for="sl">Second language on the sheet</label><select id="sl" data-f="lang">' + Object.keys(LANGNAME).filter(function (k) { return k !== "en"; }).map(function (k) { return '<option value="' + k + '"' + ((d.lang || "hi") === k ? " selected" : "") + ">" + esc(LANGNAME[k]) + "</option>"; }).join("") + "</select></div></div>";
    } else {
      f += '<div class="field"><label for="sr">Role</label><select id="sr" data-f="role"><option value="doctor"' + (d.role !== "nurse" && d.role !== "desk" ? " selected" : "") + '>Doctor</option><option value="nurse"' + (d.role === "nurse" ? " selected" : "") + '>Nurse</option><option value="desk"' + (d.role === "desk" ? " selected" : "") + '>Front desk</option></select></div>' +
        '<div class="field"><label for="sc">Registry ID or hospital ID card number</label><input id="sc" type="text" data-f="credId" value="' + esc(d.credId || "") + '"></div><div class="field"><label for="sh">Hospital</label><input id="sh" type="text" data-f="hospital" value="' + esc(d.hospital || "") + '"></div></div>' +
        '<p class="src">A hospital admin must approve staff accounts before they can open any record. Doctors and nurses see the clinical summary. Front desk sees identity and contacts only.</p>';
    }
    return '<div class="page"><header><h1>Create an account</h1><p class="lead">Free for patients. Staff accounts need approval from a hospital admin.</p></header><div class="tabs" role="tablist">' + tabs + '</div><div class="login">' + msgBox() + f + '<button class="btn" type="button" data-act="otp-signup">Send code</button><p class="src">Already registered? <a href="#signin" data-go="signin">Sign in</a>.</p></div></div>';
  }

  /* ----- patient ----- */
  function loadPatient() {
    api("GET", "/api/patient/profile").then(function (r) { S.profile = r.profile; S.draft = JSON.parse(JSON.stringify(r.profile)); S.token = r.token; S.url = r.url; render(); }).catch(function (e) { S.err = e.message; render(); });
  }
  function chipSet(list, sel, k) {
    return '<div class="chips">' + list.map(function (x) { return '<button type="button" class="chip" data-act="chip" data-k="' + k + '" data-c="' + x.c + '" aria-pressed="' + (sel.indexOf(x.c) > -1) + '">' + esc(x.en) + "</button>"; }).join("") + "</div>";
  }
  function profileForm() {
    var d = S.draft;
    var al = d.allergies.map(function (a, i) { return '<li><span>' + esc(find(ALLERGENS, a[0]).en) + " · " + esc(find(REACTIONS, a[1]).en) + " · " + ["", "Mild", "Moderate", "Severe"][a[2]] + sb(d, "a:" + a[0]) + '</span><button class="btn plain xs" type="button" data-act="rm" data-k="allergies" data-i="' + i + '">Remove</button></li>'; }).join("");
    var su = d.surgeries.map(function (a, i) { return "<li><span>" + esc(find(SURGERIES, a[0]).en) + " · " + (a[1] || "year unknown") + sb(d, "g:" + a[0]) + '</span><button class="btn plain xs" type="button" data-act="rm" data-k="surgeries" data-i="' + i + '">Remove</button></li>'; }).join("");
    var ct = d.contacts.map(function (c, i) { return '<div class="grid2"><div class="field"><label for="cn' + i + '">Contact ' + (i + 1) + ' name</label><input id="cn' + i + '" type="text" data-c="' + i + '" data-p="0" value="' + esc(c[0]) + '"></div><div class="field"><label for="cp' + i + '">Phone</label><input id="cp' + i + '" type="text" data-c="' + i + '" data-p="1" value="' + esc(c[1]) + '"></div></div>'; }).join("");
    return '<div class="form"><div class="fs"><h3>About you</h3><div class="grid2"><div class="field"><label for="pn">Name</label><input id="pn" type="text" data-d="name" value="' + esc(d.name) + '"></div><div class="field"><label for="pa">Age</label><input id="pa" type="number" min="0" max="120" data-d="age" value="' + esc(d.age) + '"></div>' +
      '<div class="field"><label for="pi">' + (d.kind === "VS" ? "Passport or visitor ID (optional)" : "ABHA number (optional)") + '</label><input id="pi" type="text" data-d="id" value="' + esc(d.id) + '"></div>' +
      '<div class="field"><label for="pb">Blood group</label><select id="pb" data-d="bg">' + GROUPS.concat(["Unknown"]).map(function (g) { return '<option' + (g === d.bg ? " selected" : "") + ">" + g + "</option>"; }).join("") + '</select></div>' +
      '<div class="field"><label for="pl">Second language on the sheet</label><select id="pl" data-d="lang">' + Object.keys(LANGNAME).map(function (k) { return '<option value="' + k + '"' + (k === d.lang ? " selected" : "") + ">" + esc(LANGNAME[k]) + "</option>"; }).join("") + "</select></div></div>" +
      (d.kind === "IN" ? '<p class="src">ABHA linking is not connected in this version. You can type the number so staff can match it. Nothing is fetched from ABDM.</p>' : "") + "</div>" +
      '<div class="fs"><h3>Allergies and reactions</h3>' + (al ? '<ul class="plist">' + al + "</ul>" : none("en")) + '<div class="grid2"><div class="field"><label for="ba">Substance</label><select id="ba">' + opts(ALLERGENS) + '</select></div><div class="field"><label for="br">Reaction</label><select id="br">' + opts(REACTIONS) + '</select></div><div class="field"><label for="bs">Severity</label><select id="bs"><option value="3">Severe</option><option value="2">Moderate</option><option value="1">Mild</option></select></div></div><button type="button" class="btn sec xs" data-act="add-allergy">Add allergy</button></div>' +
      '<div class="fs"><h3>Past surgeries</h3>' + (su ? '<ul class="plist">' + su + "</ul>" : none("en")) + '<div class="grid2"><div class="field"><label for="bg">Surgery</label><select id="bg">' + opts(SURGERIES) + '</select></div><div class="field"><label for="by">Year (0 if unknown)</label><input id="by" type="number" min="0" max="2100" value="0"></div></div><button type="button" class="btn sec xs" data-act="add-surgery">Add surgery</button></div>' +
      '<div class="fs"><h3>Implants and devices</h3>' + chipSet(IMPLANTS, d.implants, "implants") + "</div><div class=\"fs\"><h3>Conditions</h3>" + chipSet(CONDITIONS, d.conditions, "conditions") + '</div><div class="fs"><h3>Current medicines</h3>' + chipSet(MEDS, d.meds, "meds") + "</div>" +
      '<div class="fs"><h3>Emergency contacts (1 to 3)</h3>' + ct + (d.contacts.length < 3 ? '<button type="button" class="btn sec xs" data-act="add-contact">Add contact</button>' : "") + "</div>" + msgBox() +
      '<div class="row"><button class="btn" type="button" data-act="save">Save record</button></div></div>';
  }
  function passTab() {
    return '<div class="box"><h3>My emergency pass</h3><div class="qrbox"><div class="qr" role="img" aria-label="QR code for your pass">' + qrSvg(S.url) + '</div><div><b>Print it or write it to an NFC wristband</b><p class="hexbox">' + esc(S.url) + '</p><p class="src">The code holds a random pass reference and no medical data. A bystander who scans it sees a locked page, and your contacts are alerted. Only signed-in, approved staff can open it.</p></div></div>' +
      '<button class="btn danger xs" type="button" data-act="rotate">Replace pass code</button> <span class="src">Use this if a wristband is lost. The old code stops working.</span></div>' +
      '<details style="margin-top:12px"><summary>Preview: what a doctor sees</summary><div style="margin-top:10px">' + summaryHtml(S.profile, {}) + "</div></details>";
  }
  function scanTab() {
    var s = S.scan, h = '<div class="box"><h3>Read a medical report</h3><p class="src">Paste the text of a discharge summary or lab report. RED CODE suggests allergies, surgeries, implants, conditions and medicines. Nothing is saved until you review it.</p><div class="field"><label for="stx">Report text</label><textarea id="stx" rows="8" data-f="scantext"></textarea></div><button class="btn" type="button" data-act="scan">Scan text</button></div>';
    if (s) {
      var name = function (it) { var m = { a: [ALLERGENS, "Allergy"], g: [SURGERIES, "Surgery"], i: [IMPLANTS, "Implant"], c: [CONDITIONS, "Condition"], m: [MEDS, "Medicine"] }[it.t]; return it.t === "b" ? "Blood group " + it.code : m[1] + ": " + find(m[0], it.code).en + (it.t === "a" ? " (" + find(REACTIONS, it.r).en + ")" : "") + (it.t === "g" && it.y ? " (" + it.y + ")" : ""); };
      h += '<div class="review"><h3>Found ' + s.length + " item" + (s.length === 1 ? "" : "s") + '</h3>' + (s.length ? "<ul>" + s.map(function (it, i) { return "<li><label><input type=\"checkbox\" data-r=\"" + i + '"' + (it.dup ? "" : " checked") + ">" + esc(name(it)) + (it.dup ? ' <span class="dup">already on your record</span>' : "") + "</label></li>"; }).join("") + '</ul><button class="btn" type="button" data-act="apply-scan">Add selected to my record</button>' : "<p>Nothing recognised. You can add items by hand on the Record tab.</p>") + "</div>";
    }
    if (S.docs && S.docs.length) h += '<div class="box"><h3>Earlier scans</h3><ul class="plist">' + S.docs.map(function (d) { return "<li><span>" + esc(d.name) + '</span><span class="mono">' + d.found + " found · " + esc(ist(d.created_at)) + "</span></li>"; }).join("") + "</ul></div>";
    return h + msgBox();
  }
  function accessTab() {
    if (!S.access) return "<p>Loading…</p>";
    if (!S.access.length) return '<div class="box"><h3>No one has opened your record</h3><p>Every opening and every scan will be listed here.</p></div>';
    return '<div class="tbl"><table><thead><tr><th>When</th><th>Who</th><th>Hospital</th><th>Reason</th><th>Saw</th><th>Duration</th><th>Result</th></tr></thead><tbody>' + S.access.map(function (a) {
      return "<tr><td>" + esc(ist(a.t0)) + "</td><td><b>" + esc(a.who) + "</b><br>" + esc(a.role) + "<br><span class=\"mono\">" + esc(a.cred) + "</span></td><td>" + esc(a.hospital) + "</td><td>" + esc(a.reason || "None") + "</td><td>" + esc(a.viewed) + "</td><td>" + (a.dur != null ? esc(dur(a.dur)) : "Open now") + "</td><td>" + (a.kind === "bystander" ? '<span class="pill no">' : '<span class="pill part">') + esc(a.result) + "</span></td></tr>";
    }).join("") + "</tbody></table></div>";
  }
  function alertsTab() {
    if (!S.alerts) return "<p>Loading…</p>";
    if (!S.alerts.length) return '<div class="box"><h3>No alerts sent</h3><p>When staff open your record or someone scans your pass, your emergency contacts are alerted here.</p></div>';
    return '<div class="alertlist">' + S.alerts.map(function (a) { return "<div><b>To " + esc(a.to_name) + '</b> <span class="mono">' + esc(a.to_phone) + "</span> · " + esc(ist(a.created_at)) + (a.delivered_at ? " · " + (S.cfg.demoMode ? "shown here (demo)" : "sent") : " · not sent") + "<br>" + esc(a.text) + "</div>"; }).join("") + "</div>";
  }
  function accountTab() {
    return '<div class="two"><div class="box"><h3>Download my data</h3><p>Your record, access history and alerts as a JSON file.</p><button class="btn sec" type="button" data-act="export">Download</button></div>' +
      '<div class="box"><h3>Delete my account</h3><p>Erases your record, pass and history. This cannot be undone. Type DELETE to confirm.</p><div class="field"><label for="del">Confirmation</label><input id="del" type="text" data-f="del"></div><button class="btn danger" type="button" data-act="erase">Delete everything</button></div></div>' + msgBox();
  }
  function pagePortal() {
    if (!S.user || S.user.role !== "patient") return gate("patient");
    if (!S.profile) return S.err ? msgBox() : "<p>Loading your record…</p>";
    var tabs = [["profile", "Record"], ["pass", "My pass"], ["scan", "Add from a report"], ["access", "Who opened it"], ["alerts", "Alerts"], ["account", "Account"]];
    var body = S.ptab === "profile" ? profileForm() : S.ptab === "pass" ? passTab() : S.ptab === "scan" ? scanTab() : S.ptab === "access" ? accessTab() : S.ptab === "alerts" ? alertsTab() : accountTab();
    return '<div class="page"><header><h1>My record</h1><p class="lead">' + esc(S.profile.name) + " · signed in as " + esc(S.user.email) + '</p></header><div class="tabs" role="tablist">' + tabs.map(function (t) { return '<button class="tab" role="tab" type="button" data-act="ptab" data-v="' + t[0] + '" aria-selected="' + (S.ptab === t[0]) + '">' + t[1] + "</button>"; }).join("") + "</div><div>" + body + "</div></div>";
  }
  function gate(role) { return '<div class="page"><header><h1>Sign in required</h1></header><p>' + (S.user ? "This page is for " + role + " accounts." : 'Please <a href="#signin" data-go="signin">sign in</a>.') + "</p></div>"; }

  /* ----- staff ----- */
  function loadHistory() { api("GET", "/api/staff/history").then(function (r) { S.history = r.history; render(); }).catch(function () {}); }
  function pageConsole() {
    var u = S.user; if (!S.staffRole()) return gate("medical staff");
    if (u.status === "pending") return '<div class="page"><header><h1>Waiting for approval</h1></header><div class="box"><p>Your registration as <b>' + esc(u.role) + "</b> at <b>" + esc(u.hospital) + "</b> (ID " + esc(u.cred_id) + ") is waiting for a hospital admin. You cannot open any record until it is approved.</p></div></div>";
    if (u.status !== "active") return '<div class="page"><header><h1>Account not active</h1></header><p>Contact your hospital admin.</p></div>';
    var g = S.grant, h = '<div class="page"><header><h1>Staff console</h1><p class="lead">' + esc(u.name) + " · " + esc(u.role) + " · " + esc(u.hospital) + (u.role === "desk" ? ". Front desk sees identity and contacts only." : "") + "</p></header>";
    if (g) {
      h += summaryHtml(g.summary, { timer: (g.expiresAt - Date.now()) / 1000, opener: u.name + " (" + u.role + ")", closeBtn: true });
    } else {
      h += '<div class="box"><h3>Open a patient pass</h3><p class="src">Scan the QR with this device, or paste the pass code or link. Your name, ID and reason are recorded before the record opens, and the patient and their contacts are told.</p>' +
        '<div class="row"><button class="btn sec" type="button" data-act="cam-start">Scan QR with camera</button></div><div id="scanwrap"></div>' +
        '<div class="field"><label for="ct">Pass code or link</label><input id="ct" type="text" autocomplete="off" data-f="ctoken" value="' + esc(S.ctoken) + '"></div>' +
        '<div class="field"><label for="cr">Reason for break-glass</label><select id="cr" data-f="creason"><option value="">Choose a reason…</option>' + REASONS.map(function (r, i) { return '<option value="' + i + '"' + (String(S.creason) === String(i) ? " selected" : "") + ">" + esc(r) + "</option>"; }).join("") + "</select></div>" + msgBox() +
        '<button class="btn danger" type="button" data-act="open">Break glass and open</button></div>';
    }
    if (S.history) h += '<h2>My recent openings</h2>' + (S.history.length ? '<div class="tbl"><table><thead><tr><th>When</th><th>Reason</th><th>Saw</th><th>Result</th></tr></thead><tbody>' + S.history.map(function (r) { return "<tr><td>" + esc(ist(r.t0)) + "</td><td>" + esc(r.reason) + "</td><td>" + esc(r.viewed) + "</td><td>" + esc(r.result || "Open now") + "</td></tr>"; }).join("") + "</tbody></table></div>" : "<p>None yet.</p>");
    return h + "</div>";
  }
  function startTimer() {
    stopTimer();
    timer = setInterval(function () {
      if (!S.grant) return stopTimer();
      var left = (S.grant.expiresAt - Date.now()) / 1000, t = $("#timer");
      if (left <= 0) { stopTimer(); S.grant = null; S.msg = "Access expired after " + S.cfg.accessMinutes + " minutes. The record is hidden."; loadHistory(); render(); live("Access expired. Record hidden."); }
      else if (t) t.textContent = "Access ends in " + fmt(left);
    }, 1000);
  }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  /* ----- admin ----- */
  function loadAdmin() {
    api("GET", "/api/admin/staff").then(function (r) { S.staff = r.staff; return api("GET", "/api/admin/audit"); }).then(function (r) { S.audit = r; render(); }).catch(function (e) { S.err = e.message; render(); });
  }
  function pageAdmin() {
    if (!S.user || S.user.role !== "admin") return gate("hospital admin");
    var h = '<div class="page"><header><h1>Hospital admin</h1><p class="lead">Approve the doctors, nurses and desk staff who may open emergency records.</p></header>' + msgBox();
    h += '<h2>Staff accounts</h2>' + (S.staff && S.staff.length ? '<div class="tbl"><table><thead><tr><th>Name</th><th>Role</th><th>ID</th><th>Hospital</th><th>Status</th><th></th></tr></thead><tbody>' + S.staff.map(function (s) {
      var b = s.status === "pending" ? '<button class="btn xs" data-act="decide" data-id="' + s.id + '" data-v="approve" type="button">Approve</button> <button class="btn plain xs" data-act="decide" data-id="' + s.id + '" data-v="reject" type="button">Reject</button>' : s.status === "active" ? '<button class="btn plain xs" data-act="decide" data-id="' + s.id + '" data-v="disable" type="button">Disable</button>' : "";
      return "<tr><td><b>" + esc(s.name) + "</b><br>" + esc(s.email) + "<br>" + esc(s.phone) + "</td><td>" + esc(s.role) + '</td><td class="mono">' + esc(s.cred_id) + "</td><td>" + esc(s.hospital) + '</td><td><span class="badge ' + esc(s.status) + '">' + esc(s.status) + '</span></td><td class="table-actions">' + b + "</td></tr>";
    }).join("") + "</tbody></table></div>" : "<p>No staff have registered yet.</p>");
    if (S.audit) h += "<h2>Audit trail</h2><p>" + (S.audit.chain && S.audit.chain.ok !== false ? '<span class="status ok">✓ Hash chain intact</span>' : '<span class="err">✕ Chain broken. The log has been altered.</span>') + '</p><div class="tbl"><table><thead><tr><th>#</th><th>Time</th><th>Who</th><th>Event</th></tr></thead><tbody>' + S.audit.entries.slice(0, 40).map(function (e) { return "<tr><td>" + e.id + "</td><td>" + esc(ist(e.t)) + '</td><td class="mono">' + esc(e.actor) + "</td><td>" + esc(e.event) + "</td></tr>"; }).join("") + "</tbody></table></div>";
    return h + "</div>";
  }

  /* ----- QR landing page: /p/<token> ----- */
  function pageLanding() {
    var staffNote = S.user && S.staffRole() && S.user.status === "active"
      ? '<div class="box"><p>You are signed in as <b>' + esc(S.user.name) + "</b>.</p><button class=\"btn danger\" type=\"button\" data-act=\"landing-open\">Continue to break glass</button></div>"
      : '<p class="src">Medical staff: <a href="#signin" data-go="signin" data-keep="1">sign in</a> to continue. Not registered? <a href="#signup" data-go="signup">Create a staff account</a>.</p>';
    return '<div class="page"><div class="lockpanel public"><svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><h1>Emergency pass. Locked.</h1><p>This record is only for verified medical staff. No name, blood group or allergies are shown here.</p><p><b>If someone needs help, call 108 now.</b></p></div>' +
      '<div class="box"><p>This scan has been recorded and the patient\'s emergency contacts may be told.</p></div>' + staffNote + "</div>";
  }

  /* ---------- render ---------- */
  function render() {
    nav();
    var p = S.page, h = "";
    if (p === "landing") h = pageLanding();
    else if (p === "home") h = pageHome();
    else if (p === "howto") h = pageHowto();
    else if (p === "privacy") h = pagePrivacy();
    else if (p === "signin") h = pageSignin();
    else if (p === "signup") h = pageSignup();
    else if (p === "portal") h = pagePortal();
    else if (p === "console") h = pageConsole();
    else if (p === "admin") h = pageAdmin();
    else h = pageHome();
    var focus = document.activeElement && document.activeElement.id;
    $("#app").innerHTML = '<div id="live" class="sr" role="status" aria-live="polite"></div>' + h;
    if (focus) { var f = document.getElementById(focus); if (f && f.tagName !== "BUTTON") f.focus(); }
    if (p === "console" && S.grant) startTimer();
  }

  /* ---------- actions ---------- */
  function fail(e) { S.err = e.message; spin(false); render(); }
  function setUser(u) {
    S.user = u; S.auth = null; S.profile = null; S.draft = null; S.grant = null; S.history = null; S.staff = null; S.audit = null; S.access = null; S.alerts = null; S.scan = null;
    var dest = S.pendingToken && ["doctor", "nurse", "desk"].indexOf(u.role) > -1 ? "console" : homeFor(u);
    if (dest === "console" && S.pendingToken) S.ctoken = S.pendingToken;
    S.pendingToken = ""; go(dest);
  }
  function gather(d) { return d; }
  var actions = {
    logout: function () { api("POST", "/api/auth/logout", {}).finally(function () { S.user = null; S.profile = null; S.grant = null; stopTimer(); S.msg = "You are signed out."; go("home"); }); },
    role: function (el) { S.signupRole = el.dataset.v; S.err = ""; render(); },
    "otp-signup": function () {
      var d = S.sdraft || {}, staff = S.signupRole === "staff", body = { purpose: "signup", email: d.email, name: d.name, phone: d.phone };
      if (staff) { body.role = d.role || "doctor"; body.credId = d.credId; body.hospital = d.hospital; } else { body.role = "patient"; body.patientType = d.patientType || "IN"; body.lang = d.lang || ((d.patientType === "VS") ? "en" : "hi"); }
      api("POST", "/api/auth/otp/request", body).then(function (r) { S.auth = { purpose: "signup", email: String(d.email || "").trim().toLowerCase(), demoCode: r.demoCode, hint: r.hint }; S.err = ""; render(); }).catch(fail);
    },
    "otp-login": function () {
      var email = S.draftEmail || "";
      api("POST", "/api/auth/otp/request", { purpose: "login", email: email }).then(function (r) { S.auth = { purpose: "login", email: email.trim().toLowerCase(), demoCode: r.demoCode, hint: r.hint }; S.err = ""; render(); }).catch(fail);
    },
    "auth-back": function () { S.auth = null; S.err = ""; render(); },
    verify: function () { api("POST", "/api/auth/otp/verify", { email: S.auth.email, code: S.codeIn || "" }).then(function (r) { S.codeIn = ""; setUser(r.user); }).catch(fail); },
    ptab: function (el) {
      S.ptab = el.dataset.v; S.err = "";
      if (S.ptab === "access") api("GET", "/api/patient/access").then(function (r) { S.access = r.access; render(); });
      if (S.ptab === "alerts") api("GET", "/api/patient/alerts").then(function (r) { S.alerts = r.alerts; render(); });
      if (S.ptab === "scan") api("GET", "/api/patient/docs").then(function (r) { S.docs = r.docs; render(); });
      render();
    },
    chip: function (el) { var a = S.draft[el.dataset.k], c = el.dataset.c, i = a.indexOf(c); if (i > -1) a.splice(i, 1); else { a.push(c); S.draft.src[{ implants: "i", conditions: "c", meds: "m" }[el.dataset.k] + ":" + c] = "S"; } render(); },
    rm: function (el) { var k = el.dataset.k, row = S.draft[k].splice(Number(el.dataset.i), 1)[0]; delete S.draft.src[(k === "allergies" ? "a" : "g") + ":" + row[0]]; render(); },
    "add-allergy": function () { var a = $("#ba").value; if (S.draft.allergies.some(function (x) { return x[0] === a; })) { S.err = "That substance is already listed."; return render(); } S.draft.allergies.push([a, $("#br").value, Number($("#bs").value)]); S.draft.src["a:" + a] = "S"; S.err = ""; render(); },
    "add-surgery": function () { var g = $("#bg").value, y = parseInt($("#by").value, 10) || 0; S.draft.surgeries.push([g, y]); S.draft.src["g:" + g] = "S"; render(); },
    "add-contact": function () { S.draft.contacts.push(["", ""]); render(); },
    save: function () {
      S.draft.age = Number(S.draft.age);
      api("PUT", "/api/patient/profile", { profile: S.draft }).then(function (r) { S.profile = r.profile; S.draft = JSON.parse(JSON.stringify(r.profile)); S.msg = "Saved. Your pass now shows this record to approved staff."; render(); }).catch(fail);
    },
    rotate: function () { api("POST", "/api/patient/pass/rotate", {}).then(function (r) { S.token = r.token; S.url = r.url; S.msg = "New pass code created. Print the new QR. The old one no longer works."; render(); }).catch(fail); },
    scan: function () { api("POST", "/api/patient/scan-text", { text: S.scantext || "", name: "Pasted report" }).then(function (r) { S.scan = r.items; return api("GET", "/api/patient/docs"); }).then(function (r) { S.docs = r.docs; S.err = ""; render(); }).catch(fail); },
    "apply-scan": function () {
      var d = S.draft, boxes = document.querySelectorAll("[data-r]");
      boxes.forEach(function (b) {
        if (!b.checked) return; var it = S.scan[Number(b.dataset.r)];
        if (it.t === "a" && !d.allergies.some(function (x) { return x[0] === it.code; })) { d.allergies.push([it.code, it.r, it.s]); d.src["a:" + it.code] = "F"; }
        else if (it.t === "g") { d.surgeries.push([it.code, it.y || 0]); d.src["g:" + it.code] = "F"; }
        else if (it.t === "b") d.bg = it.code;
        else if ({ i: "implants", c: "conditions", m: "meds" }[it.t] && d[{ i: "implants", c: "conditions", m: "meds" }[it.t]].indexOf(it.code) < 0) { d[{ i: "implants", c: "conditions", m: "meds" }[it.t]].push(it.code); d.src[it.t + ":" + it.code] = "F"; }
      });
      S.scan = null; S.ptab = "profile"; api("PUT", "/api/patient/profile", { profile: d }).then(function (r) { S.profile = r.profile; S.draft = JSON.parse(JSON.stringify(r.profile)); S.msg = "Added to your record. Items are marked as coming from a file."; render(); }).catch(fail);
    },
    export: function () { api("GET", "/api/patient/export").then(function (r) { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: "application/json" })); a.download = "red-code-my-data.json"; a.click(); }).catch(fail); },
    erase: function () { api("DELETE", "/api/patient/account", { confirm: S.delIn || "" }).then(function () { S.user = null; S.profile = null; S.msg = "Your account and data were erased."; go("home"); }).catch(fail); },
    open: function () {
      api("POST", "/api/staff/open", { token: S.ctoken, reason: S.creason === "" ? -1 : Number(S.creason) }).then(function (r) { S.grant = r; S.ctoken = ""; S.err = ""; loadHistory(); render(); live("Record opened"); }).catch(fail);
    },
    "grant-close": function () { var id = S.grant && S.grant.grantId; stopTimer(); S.grant = null; api("POST", "/api/staff/grant/" + id + "/close", {}).then(function () { S.msg = "Access closed. The record is hidden."; loadHistory(); render(); }).catch(fail); },
    "cam-start": function () {
      var w = $("#scanwrap");
      if (!("BarcodeDetector" in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { S.err = "This browser cannot read QR codes in the page. Scan with the phone camera app, or paste the pass link below. Chrome on Mac, Android or ChromeOS supports scanning here."; return render(); }
      var det; try { det = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { S.err = "QR reading is not available in this browser."; return render(); }
      navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then(function (stream) {
        camStop();
        var v = document.createElement("video"); v.setAttribute("playsinline", ""); v.muted = true; v.srcObject = stream; v.style.cssText = "width:100%;max-width:420px;border-radius:8px;margin:8px 0;background:#000";
        w.innerHTML = '<p class="src">Hold the QR in front of the camera.</p>'; w.appendChild(v);
        var b = document.createElement("button"); b.type = "button"; b.className = "btn plain xs"; b.textContent = "Stop camera"; b.dataset.act = "cam-stop"; w.appendChild(b);
        v.play(); cam = { stream: stream, id: setInterval(function () {
          if (v.readyState < 2) return;
          det.detect(v).then(function (r) {
            for (var i = 0; i < r.length; i++) {
              var m = String(r[i].rawValue || "").match(/\/p\/([A-Za-z0-9_-]{16,64})\/?$/);
              if (m) { camStop(); S.ctoken = m[1]; S.err = ""; S.msg = "QR read. Choose a reason, then break glass."; render(); live("QR read"); return; }
            }
          }).catch(function () {});
        }, 300) };
      }).catch(function () { S.err = "Camera blocked. Allow camera access for this site in the browser, then try again."; render(); });
    },
    "cam-stop": function () { camStop(); var w = $("#scanwrap"); if (w) w.innerHTML = ""; },
    "landing-open": function () { S.ctoken = S.pendingToken; go("console"); },
    decide: function (el) { api("POST", "/api/admin/staff/" + el.dataset.id + "/decision", { decision: el.dataset.v }).then(function () { S.msg = "Done."; loadAdmin(); }).catch(fail); }
  };

  document.addEventListener("click", function (e) {
    var a = e.target.closest("[data-act]");
    if (a && actions[a.dataset.act]) { e.preventDefault(); if (S.busy) return; S.msg = ""; actions[a.dataset.act](a); return; }
    var g = e.target.closest("[data-go]");
    if (g) { e.preventDefault(); S.msg = ""; if (!g.dataset.keep) S.pendingToken = S.pendingToken; go(g.dataset.go); return; }
    var b = e.target.closest("[data-act^=size], #hcBtn");
  });
  function onInput(e) {
    var t = e.target, f = t.dataset.f, d = t.dataset.d;
    if (f === "email") { if (S.page === "signup") (S.sdraft = S.sdraft || {}).email = t.value; else S.draftEmail = t.value; }
    else if (f === "code") S.codeIn = t.value;
    else if (["name", "phone", "credId", "hospital", "role"].indexOf(f) > -1 && S.page === "signup") (S.sdraft = S.sdraft || {})[f] = t.value;
    else if (f === "patientType" || f === "lang") { (S.sdraft = S.sdraft || {})[f] = t.value; if (f === "patientType" && !S.sdraft.langSet) S.sdraft.lang = t.value === "VS" ? "de" : "hi"; if (f === "lang") S.sdraft.langSet = 1; if (f === "patientType") render(); }
    else if (f === "scantext") S.scantext = t.value;
    else if (f === "del") S.delIn = t.value;
    else if (f === "ctoken") S.ctoken = t.value;
    else if (f === "creason") S.creason = t.value;
    else if (d && S.draft) S.draft[d] = t.value;
    else if (t.dataset.c !== undefined && t.dataset.p !== undefined && S.draft) S.draft.contacts[Number(t.dataset.c)][Number(t.dataset.p)] = t.value;
  }
  document.addEventListener("input", onInput); document.addEventListener("change", onInput);
  document.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type !== "checkbox") { var b = e.target.closest(".login, .box"); var btn = b && b.querySelector("[data-act]"); if (btn && btn.dataset.act !== "auth-back") { e.preventDefault(); btn.click(); } } });

  /* display options (text size, high contrast) */
  var size = 100;
  document.querySelector(".util").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.act === "size+") size = Math.min(130, size + 10); else if (b.dataset.act === "size-") size = Math.max(90, size - 10); else if (b.dataset.act === "size0") size = 100;
    else if (b.id === "hcBtn") { var on = document.documentElement.getAttribute("data-hc") !== "1"; if (on) document.documentElement.setAttribute("data-hc", "1"); else document.documentElement.removeAttribute("data-hc"); b.setAttribute("aria-pressed", String(on)); }
    document.documentElement.style.fontSize = size + "%";
  });
  window.addEventListener("hashchange", function () { var p = location.hash.slice(1); if (p && p !== S.page && p !== "landing") { S.page = p; onPage(); render(); } });
  window.addEventListener("pagehide", function () { /* nothing is kept in the browser */ });

  /* ---------- start ---------- */
  function start() {
    var m = location.pathname.match(/^\/p\/([A-Za-z0-9_-]{16,64})\/?$/);
    Promise.all([api("GET", "/api/config").catch(function () { return {}; }), api("GET", "/api/me").catch(function () { return {}; })]).then(function (r) {
      if (r[0].demoMode !== undefined) S.cfg = r[0]; S.user = r[1].user || null;
      if (m) {
        S.pendingToken = m[1]; S.page = "landing";
        api("POST", "/api/public/scan", { token: m[1] }).catch(function () {}).then(function () { render(); });
      } else { var p = location.hash.slice(1); S.page = p && /^[a-z]+$/.test(p) ? p : (S.user ? homeFor(S.user) : "home"); onPage(); }
      render();
    });
  }
  start();
})();
