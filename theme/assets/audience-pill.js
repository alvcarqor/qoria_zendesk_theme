/* Audience pill.
 * Templates print each article's labels into a hidden <span class="audience-labels">. This reads the one
 * that starts with "audience-" (e.g. "audience-it-admins") and shows a pill. Nothing is added to the article
 * body, so search snippets and excerpts never see it. Articles without an audience label show no pill.
 * To rename an audience for readers, edit NAMES below; anything not listed is made readable automatically.
 */
(function () {
  var PREFIX = "audience-";
  var NAMES = {
    "it-admins": "IT admins",
    "teachers": "Teachers",
    "school-leaders": "School leaders"
  };
  var ACRONYMS = { it: "IT", sis: "SIS", ldap: "LDAP", mdm: "MDM", sso: "SSO" };

  function readable(slug) {
    if (NAMES[slug]) return NAMES[slug];
    var words = slug.split("-").filter(Boolean).map(function (w, i) {
      if (ACRONYMS[w]) return ACRONYMS[w];
      return i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    });
    return words.join(" ");
  }

  function build() {
    var holders = document.querySelectorAll(".audience-labels:not([data-done])");
    for (var i = 0; i < holders.length; i++) {
      var holder = holders[i];
      holder.setAttribute("data-done", "1");
      var slug = null;
      var items = holder.querySelectorAll("b");
      for (var j = 0; j < items.length; j++) {
        var text = (items[j].textContent || "").trim().toLowerCase();
        if (text.indexOf(PREFIX) === 0 && text.length > PREFIX.length) { slug = text.slice(PREFIX.length); break; }
      }
      if (!slug) continue;
      var pill = document.createElement("span");
      pill.className = "audience-pill";
      var name = readable(slug);
      pill.textContent = holder.getAttribute("data-size") === "large" ? "For " + name : name;
      holder.parentNode.insertBefore(pill, holder.nextSibling);
    }
  }

  /* Search-as-you-type dropdown: Zendesk draws it, so it has no label data. For each suggested article we
   * look the labels up once (same-origin Help Center API, so restricted articles follow the reader's access)
   * and keep the answer for the session. */
  var cache = {};
  function slugFrom(labels) {
    for (var k = 0; k < (labels || []).length; k++) {
      var t = String(labels[k]).trim().toLowerCase();
      if (t.indexOf(PREFIX) === 0 && t.length > PREFIX.length) return t.slice(PREFIX.length);
    }
    return null;
  }
  function addPill(link, slug) {
    if (!slug || link.querySelector(".audience-pill")) return;
    var pill = document.createElement("span");
    pill.className = "audience-pill audience-pill-suggest";
    pill.textContent = readable(slug);
    if (link.closest(".search-result-title")) { pill.className = "audience-pill"; link.parentNode.appendChild(pill); }
    else link.appendChild(pill);
  }
  function suggest() {
    var links = document.querySelectorAll('zd-autocomplete a[href*="/articles/"]:not([data-aud]), .search-result-title a[href*="/articles/"]:not([data-aud])');
    Array.prototype.forEach.call(links, function (link) {
      link.setAttribute("data-aud", "1");
      var m = /\/articles\/(\d+)/.exec(link.getAttribute("href") || "");
      if (!m) return;
      var id = m[1];
      if (!cache[id]) {
        cache[id] = fetch("/api/v2/help_center/articles/" + id + ".json", { credentials: "same-origin" })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) { return d && d.article ? slugFrom(d.article.label_names) : null; })
          .catch(function () { return null; });
      }
      cache[id].then(function (slug) { addPill(link, slug); });
    });
  }
  if (window.MutationObserver) {
    new MutationObserver(suggest).observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
