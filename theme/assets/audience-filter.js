/* Audience filter: a row of buttons under the search box (home page) and above the results (search page).
 *
 *  - Home and other pages: picking an audience is remembered for the visit, and the search carries it to the results
 *    page, which opens already filtered.
 *  - Results page: picking an audience asks the Help Center search API for articles matching the same search words
 *    AND carrying the label "audience:<name>", and shows those instead of the normal list. "All" puts the normal
 *    list back. Articles with no audience label only appear under "All".
 *
 * Why the API and not hiding results: Zendesk only renders one page of results, so hiding would miss matches on
 * later pages. The API is same-origin, so restricted articles follow the reader's own access.
 *
 * The buttons are built from the Help Center's own article labels: every label "audience:<name>" that is on at least
 * one article becomes a button, so adding an audience in the portal and publishing an article with it is enough.
 * AUDIENCES below is only the fallback if the label list can't be fetched.
 */
(function () {
  var AUDIENCES = ["IT admins", "Teachers"]; // fallback only, used if the label list can't be fetched
  var PER_PAGE = 15;
  var STORE = "qoriaAudience";

  var qs = new URLSearchParams(location.search);
  var onResults = /\/search(\/|$|\?)/.test(location.pathname);
  var query = qs.get("query") || "";
  var localeMatch = /\/hc\/([^/]+)\//.exec(location.pathname);
  var locale = localeMatch ? localeMatch[1] : "";

  function stored() { try { return sessionStorage.getItem(STORE) || ""; } catch (e) { return ""; } }
  function store(v) { try { if (v) sessionStorage.setItem(STORE, v); else sessionStorage.removeItem(STORE); } catch (e) { /* private mode: fine */ } }
  function known(name) {
    var n = String(name || "").toLowerCase();
    return AUDIENCES.filter(function (a) { return a.toLowerCase() === n; })[0] || "";
  }

  var current = "";       // the audience chosen, "" = All
  var page = 1;
  var token = 0;          // bumped on every request so a slow, older answer can't overwrite a newer one
  var original = null;    // the results as Zendesk rendered them, kept so "All" can put them back
  var rows = [];          // every button row on the page (there can be more than one)

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  /* The API wraps matched words in <em>. Keep only those tags; everything else stays escaped text. */
  function snippet(s) { return esc(s).replace(/&lt;(\/?)em&gt;/g, "<$1em>"); }

  function addStyle() {
    var s = document.createElement("style");
    s.textContent =
      ".audience-filter{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:18px 0}" +
      ".audience-filter-label{font-weight:600;margin-right:4px}" +
      ".audience-filter-btn{padding:8px 18px;border-radius:999px;border:2px solid #c5cbd8;background:#fff;color:#14183c;font:inherit;font-weight:600;font-size:15px;line-height:1.2;cursor:pointer}" +
      ".audience-filter-btn:hover{border-color:#4a54a6}" +
      ".audience-filter-btn:focus-visible{outline:3px solid #f2c464;outline-offset:2px}" +
      ".audience-filter-btn[aria-pressed=true]{background:#4a54a6;border-color:#4a54a6;color:#fff}" +
      ".audience-filter-note{margin:0 0 12px}" +
      /* room between a title and its pill, and full-width cards even when a result has little text */
      ".search-result-title .audience-pill{margin-left:10px}" +
      ".search-results-list > li{width:100%;box-sizing:border-box;margin-left:0}" +
      ".search-results-list > li > article{width:100%}";
    document.head.appendChild(s);
  }

  /* ---- search forms: carry the choice, and say so in the box ---- */
  function forms() { return document.querySelectorAll("form[role=search], form.search"); }
  function syncForms() {
    /* Only the home page and the results page have the audience buttons, so only they name an audience in the box and
       carry it into the search. Everywhere else (articles, categories, sections) the search just searches everything. */
    var chosen = (onResults || document.querySelector(".hero-home, .rd-hero")) ? current : "";
    Array.prototype.forEach.call(forms(), function (f) {
      var h = f.querySelector("input[name=audience]");
      if (chosen) {
        if (!h) { h = document.createElement("input"); h.type = "hidden"; h.name = "audience"; f.appendChild(h); }
        h.value = chosen;
      } else if (h && h.parentNode) h.parentNode.removeChild(h);
      var box = f.querySelector("input[type=search], input[name=query]");
      if (box) {
        if (box.getAttribute("data-aud-ph") === null) box.setAttribute("data-aud-ph", box.getAttribute("placeholder") || "");
        box.setAttribute("placeholder", chosen ? "Search articles for " + chosen : box.getAttribute("data-aud-ph"));
      }
    });
  }

  /* ---- results page ---- */
  function list() { return document.querySelector(".search-results-list"); }
  function heading() { return document.querySelector(".search-results-subheading"); }
  function zendeskPager() { return document.querySelector("nav.pagination, .pagination"); }

  /* Category > section, like the normal results. The search API sends them alongside the results. */
  function crumbsHtml(r, sections, categories) {
    var sec = sections[r.section_id];
    var cat = sec && categories[sec.category_id];
    var steps = [cat, sec].filter(Boolean).map(function (x) {
      return '<li><a href="' + esc(x.html_url) + '">' + esc(x.name) + "</a></li>";
    });
    return steps.length
      ? '<div class="search-result-meta-container"><nav aria-label="' + esc("Location of " + r.title) + '"><ol class="breadcrumbs search-result-breadcrumbs">' + steps.join("") + "</ol></nav></div>"
      : "";
  }
  function resultHtml(r, sections, categories) {
    var when = r.edited_at || r.created_at;
    var date = when ? new Date(when).toLocaleDateString(document.documentElement.lang || undefined) : "";
    return '<li><article><header><div class="search-result-title-container"><h2 class="search-result-title">' +
      '<a href="' + esc(r.html_url) + '">' + esc(r.title) + "</a></h2></div>" + crumbsHtml(r, sections, categories) + "</header>" +
      '<div class="search-result-description-container"><p class="search-result-description">' + snippet(r.snippet) + "</p></div>" +
      (date ? '<div class="search-result-meta-container"><span class="meta-data">Last updated ' + esc(date) + "</span></div>" : "") +
      "</article></li>";
  }
  function removeMore() {
    var old = document.getElementById("audience-filter-more");
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }
  function ensureList() {
    var ul = list();
    if (ul) return ul;
    /* A search with no results has no list: make one so an audience can still show matches. */
    var host = document.getElementById("main-content") || document.querySelector(".search-results-container");
    if (!host) return null;
    ul = document.createElement("ul");
    ul.className = "search-results-list";
    host.appendChild(ul);
    return ul;
  }
  function restore() {
    token++;
    removeMore();
    var ul = list(), h = heading(), pager = zendeskPager();
    if (original && ul) { ul.innerHTML = original.list; if (h) h.textContent = original.heading; }
    if (pager) pager.style.display = "";
  }
  function load(append) {
    var ul = ensureList(), h = heading();
    if (!ul) return;
    var mine = ++token;
    var url = "/api/v2/help_center/articles/search.json?query=" + encodeURIComponent(query) +
      "&label_names=" + encodeURIComponent("audience:" + current) +
      "&include=sections,categories&per_page=" + PER_PAGE + "&page=" + page + (locale ? "&locale=" + encodeURIComponent(locale) : "");
    fetch(url, { credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error("search " + r.status); return r.json(); })
      .then(function (d) {
        if (mine !== token) return;
        var sections = {}, categories = {};
        (d.sections || []).forEach(function (x) { sections[x.id] = x; });
        (d.categories || []).forEach(function (x) { categories[x.id] = x; });
        var html = (d.results || []).map(function (r) { return resultHtml(r, sections, categories); }).join("");
        if (append) ul.insertAdjacentHTML("beforeend", html);
        else ul.innerHTML = html || '<li><p class="search-result-description">No articles for this audience match your search. Choose All to see every result.</p></li>';
        if (h) h.textContent = (d.count || 0) + (d.count === 1 ? " result" : " results") + " for “" + query + "”, for " + current;
        var pager = zendeskPager();
        if (pager) pager.style.display = "none";
        removeMore();
        if (d.next_page) {
          var more = document.createElement("button");
          more.type = "button";
          more.id = "audience-filter-more";
          more.className = "button";
          more.textContent = "Show more";
          more.addEventListener("click", function () { page++; more.disabled = true; load(true); });
          ul.parentNode.insertBefore(more, ul.nextSibling);
        }
      })
      .catch(function () {
        if (mine !== token) return;
        restore();
        mark("");
        var note = document.createElement("p");
        note.className = "search-result-description audience-filter-note";
        note.textContent = "Couldn't apply the audience filter just now. Showing all results.";
        ul.parentNode.insertBefore(note, ul);
        setTimeout(function () { if (note.parentNode) note.parentNode.removeChild(note); }, 6000);
      });
  }

  /* ---- the button rows ---- */
  function mark(value) {
    current = value;
    store(value);
    rows.forEach(function (row) {
      Array.prototype.forEach.call(row.querySelectorAll("button"), function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-audience") === value ? "true" : "false");
      });
    });
    syncForms();
    if (onResults) {
      var u = new URL(location.href);
      if (value) u.searchParams.set("audience", value); else u.searchParams.delete("audience");
      history.replaceState(null, "", u.toString());
    }
  }
  function choose(value) {
    if (value === current) return;
    mark(value);
    if (!onResults || !query) return;
    page = 1;
    if (value) load(false); else restore();
  }
  function makeRow() {
    var row = document.createElement("div");
    row.className = "audience-filter";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "Audience");
    var label = document.createElement("span");
    label.className = "audience-filter-label";
    label.textContent = onResults ? "Audience:" : "I'm looking for help as:";
    row.appendChild(label);
    [""].concat(AUDIENCES).forEach(function (name) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "audience-filter-btn";
      b.setAttribute("data-audience", name);
      if (name) b.setAttribute("data-aud-key", name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""));
      b.setAttribute("aria-pressed", "false");
      b.textContent = name || "All";
      b.addEventListener("click", function () { choose(name); });
      row.appendChild(b);
    });
    rows.push(row);
    return row;
  }

  function build() {
    if (!AUDIENCES.length) return; // no audience labels in this help centre: no filter row, nothing to filter
    addStyle();
    if (onResults) {
      var container = document.querySelector(".search-results-container");
      if (!container || !container.parentNode || !query) return; // nothing to filter without search words
      if (list()) original = { list: list().innerHTML, heading: heading() ? heading().textContent : "" };
      else if (heading()) original = { list: "", heading: heading().textContent };
      var heroBox = document.querySelector(".hero-search .rd-search-box");
      if (heroBox && heroBox.parentNode) heroBox.parentNode.insertBefore(makeRow(), heroBox.nextSibling); // inside the banner, under the search box
      else container.parentNode.insertBefore(makeRow(), container);
    } else {
      var home = document.querySelector(".site-search");
      if (!home) { current = known(stored()); syncForms(); return; }
      /* Between the "How can we help you today?" heading and the search box: pick who you are, then search. */
      var box = home.querySelector("form[role=search], form.search");
      var anchor = box;
      while (anchor && anchor.parentNode !== home) anchor = anchor.parentNode;
      if (anchor) home.insertBefore(makeRow(), anchor); else home.appendChild(makeRow());
    }
    var wanted = known(qs.get("audience")) || (onResults ? "" : known(stored()));
    mark("");
    if (wanted) choose(wanted);
    else if (!onResults) syncForms();
  }

  /* Ask the Help Center which "audience:" labels exist (and are used), then build. Falls back to AUDIENCES. */
  function loadAudiences() {
    var found = {}, names = [], pages = 0;
    function next(url) {
      return fetch(url, { credentials: "same-origin" })
        .then(function (r) { if (!r.ok) throw new Error("labels " + r.status); return r.json(); })
        .then(function (d) {
          (d.labels || []).forEach(function (l) {
            var m = /^audience:\s*(.+)$/i.exec(l.name || "");
            if (!m || l.article_count === 0) return;
            var n = m[1].trim(), k = n.toLowerCase();
            if (!found[k]) { found[k] = 1; names.push(n); }
          });
          if (d.next_page && ++pages < 5) return next(d.next_page);
        });
    }
    return next("/api/v2/help_center/articles/labels.json?per_page=100").then(function () {
      names.sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
      return names;
    });
  }
  function start() {
    var done = false;
    function go(list) { if (done) return; done = true; if (list) AUDIENCES = list; build(); }
    setTimeout(function () { go(null); }, 3000);
    loadAudiences().then(go, function () { go(null); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
