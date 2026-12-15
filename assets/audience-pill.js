/* Audience pill.
 * Shows who an article is for, as a yellow pill, from an article label that starts with "audience-"
 * (for example "audience-it-admins"). Nothing is added to the article body, so search snippets and excerpts
 * never see it. Articles without an audience label show no pill.
 *
 * How: the script finds article links on the page (and the article's own page), asks the Help Center API for
 * each article's labels once, and keeps the answer for the session. The API is same-origin, so restricted
 * articles follow the reader's own access.
 *
 * To rename an audience for readers, edit NAMES below; anything not listed is made readable automatically.
 */
(function () {
  var PREFIX = "audience-";
  var NAMES = { "it-admins": "IT admins", "teachers": "Teachers", "school-leaders": "School leaders" };
  var ACRONYMS = { it: "IT", sis: "SIS", ldap: "LDAP", mdm: "MDM", sso: "SSO" };

  function readable(slug) {
    if (NAMES[slug]) return NAMES[slug];
    return slug.split("-").filter(Boolean).map(function (w, i) {
      if (ACRONYMS[w]) return ACRONYMS[w];
      return i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    }).join(" ");
  }

  /* The audience text to show, or null. Two label styles:
   *   "audience:IT admins"  -> shown exactly as written (what the portal sends: its Audiences setting's name)
   *   "audience-it-admins"  -> older style; made readable with NAMES / title-casing below */
  function slugFrom(labels) {
    for (var k = 0; k < (labels || []).length; k++) {
      var raw = String(labels[k]).trim();
      var lower = raw.toLowerCase();
      if (lower.indexOf("audience:") === 0 && raw.length > 9) return { text: raw.slice(9).trim() };
      if (lower.indexOf(PREFIX) === 0 && lower.length > PREFIX.length) return { slug: lower.slice(PREFIX.length) };
    }
    return null;
  }
  function shown(found) { return found.text ? found.text : readable(found.slug); }

  var cache = {};
  function audienceFor(id) {
    if (!cache[id]) {
      cache[id] = fetch("/api/v2/help_center/articles/" + id + ".json", { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { return d && d.article ? slugFrom(d.article.label_names) : null; })
        .catch(function () { return null; });
    }
    return cache[id];
  }

  /* Article id from a link. Search results link through a tracking address
   * (/hc/xx/search/click?data=...) whose "data" holds the real article address, so unpack that first. */
  function idOf(href) {
    href = href || "";
    var m = /\/articles\/(\d+)/.exec(href);
    if (m) return m[1];
    var d = /[?&]data=([^&]+)/.exec(href);
    if (d) {
      try {
        var text = atob(decodeURIComponent(d[1]).split("--")[0]);
        m = /\/articles\/(\d+)/.exec(text);
        if (m) return m[1];
      } catch (e) { /* not a link we can read: no pill */ }
    }
    return null;
  }

  function makePill(slug, large, extra) {
    var pill = document.createElement("span");
    pill.className = "audience-pill" + (extra ? " " + extra : "");
    pill.textContent = large ? "For " + shown(slug) : shown(slug);
    /* The audience's name as a plain key (e.g. "it-admins"), so the stylesheet can colour each audience. */
    pill.setAttribute("data-aud-key", shown(slug).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""));
    return pill;
  }

  /* Where the pill goes for each kind of article link. Each rule: link selector, then how to place the pill. */
  var RULES = [
    { sel: ".search-results-list .search-result-title a", place: function (a, p) {
        var li = a.closest("li");
        if (li && li.querySelector(".audience-pill")) return;
        var h = a.closest(".search-result-title") || a.parentNode;
        h.appendChild(p);
      } },
    { sel: "a.subsection-article-link", place: function (a, p) { a.insertBefore(p, a.querySelector(".internal-article-icon")); } },
    { sel: "a.category-link[href*='/articles/']", place: function (a, p) { var t = a.querySelector(".category-title"); if (t) t.parentNode.insertBefore(p, t.nextSibling); } },
    { sel: "a.rd-recent-card[href*='/articles/']", place: function (a, p) { a.insertBefore(p, a.querySelector(".rd-recent-when")); } },
    { sel: "a.article-link[href*='/articles/']", place: function (a, p) { var t = a.querySelector(".article-title"); if (t) t.parentNode.insertBefore(p, t.nextSibling); } }
  ];

  /* Search-as-you-type dropdown. Zendesk draws it as <zd-autocomplete-multibrand role="option"> rows with a title
   * and breadcrumbs only: no link and no article id. So we run the same search for the typed text through the
   * Help Center API (same-origin, follows the reader's access), match each row to an article by its title, and
   * put the pill at the end of the title. Rows we can't match get no pill. */
  var suggestCache = {};
  function normTitle(t) { return String(t || "").replace(/\s+/g, " ").trim().toLowerCase(); }
  function suggestLookup(query) {
    if (!suggestCache[query]) {
      suggestCache[query] = fetch("/api/v2/help_center/articles/search.json?per_page=50&query=" + encodeURIComponent(query), { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          var byTitle = {};
          ((d && d.results) || []).forEach(function (a) {
            var key = normTitle(a.title || a.name);
            var found = slugFrom(a.label_names);
            if (key && !(key in byTitle)) byTitle[key] = found;
          });
          return byTitle;
        })
        .catch(function () { return {}; });
    }
    return suggestCache[query];
  }
  var suggestResolved = {};
  /* Idempotent and synchronous once the answer is known: Zendesk redraws rows on hover (wiping the pill), and
   * this runs in a MutationObserver callback, which fires before the next paint, so the pill never visibly blinks. */
  function scanSuggestions() {
    var rows = document.querySelectorAll('zd-autocomplete [role="option"]');
    if (!rows.length) return;
    var input = document.querySelector('input[type="search"], input[name="query"]');
    var query = input && input.value ? input.value.trim() : "";
    if (!query) return;
    var known = suggestResolved[query];
    if (!known) {
      suggestLookup(query).then(function (map) { suggestResolved[query] = map; scanSuggestions(); });
      return;
    }
    Array.prototype.forEach.call(rows, function (row) {
      var title = row.querySelector("zd-autocomplete-title-multibrand");
      if (!title) return;
      var pill = title.querySelector(".audience-pill");
      var key = normTitle(Array.prototype.filter.call(title.childNodes, function (n) { return n !== pill; }).map(function (n) { return n.textContent; }).join(""));
      var found = known[key];
      if (found && !pill) title.appendChild(makePill(found, false, "audience-pill-suggest"));
      else if (!found && pill) pill.parentNode.removeChild(pill);
      /* With an audience picked (home page / results page only), hide rows tagged for a different audience.
         Rows with no audience label are general articles and stay. */
      var chosen = "";
      try { chosen = sessionStorage.getItem("qoriaAudience") || ""; } catch (e) { chosen = ""; }
      var filterOn = chosen && (document.querySelector(".hero-home, .rd-hero") || /\/search(\/|$|\?)/.test(location.pathname));
      row.style.display = (filterOn && found && shown(found).toLowerCase() !== chosen.toLowerCase()) ? "none" : "";
    });
  }
  if (window.MutationObserver) new MutationObserver(scanSuggestions).observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  function scan() {
    RULES.forEach(function (rule) {
      var links = document.querySelectorAll(rule.sel + ":not([data-aud])");
      Array.prototype.forEach.call(links, function (a) {
        a.setAttribute("data-aud", "1");
        var id = idOf(a.getAttribute("href"));
        if (!id) return;
        audienceFor(id).then(function (slug) {
          if (slug && !a.querySelector(".audience-pill") && !(a.parentNode && a.parentNode.id !== "rd-recent" && a.parentNode.querySelector(".audience-pill"))) {
            rule.place(a, makePill(slug, false, rule.extra));
          }
        });
      });
    });

    /* The article's own page: a pill beside the Updated line (falls back to above the title). */
    var title = document.querySelector(".article-title");
    var self = idOf(location.pathname);
    if (title && self && !title.hasAttribute("data-aud")) {
      title.setAttribute("data-aud", "1");
      audienceFor(self).then(function (slug) {
        if (!slug) return;
        var meta = document.querySelector(".article .metadata-left, .hero-article .metadata-left");
        if (meta) meta.appendChild(makePill(slug, true, "audience-pill-meta"));
        else title.parentNode.insertBefore(makePill(slug, true, "audience-pill-large"), title);
      });
    }
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; scan(); }, 50);
  }
  if (window.MutationObserver) new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan);
  else scan();
})();
