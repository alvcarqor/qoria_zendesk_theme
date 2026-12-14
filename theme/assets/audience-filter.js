/* Audience filter for the search results page.
 * Adds an "Audience" block to the results sidebar. Choosing an audience asks the Help Center search API for articles
 * that match the same search words AND carry the label "audience:<name>", and shows those instead of the normal list.
 * "All" puts the normal list back. Articles without an audience label are only ever shown under "All".
 *
 * Why the API and not just hiding results: Zendesk only renders one page of results, so hiding would miss matches
 * on later pages. The API is same-origin, so restricted articles follow the reader's own access.
 *
 * To change which audiences are offered, edit AUDIENCES below (the text after "audience:" on the label; matching
 * ignores case). It should list the same names as the portal's Audiences setting.
 */
(function () {
  var AUDIENCES = ["IT admins", "Teachers", "School leaders"];
  var PER_PAGE = 15;

  if (!/\/search(\/|$|\?)/.test(location.pathname)) return;

  var qs = new URLSearchParams(location.search);
  var query = qs.get("query") || "";
  if (!query) return;
  var localeMatch = /\/hc\/([^/]+)\//.exec(location.pathname);
  var locale = localeMatch ? localeMatch[1] : "";

  var current = "";       // the audience chosen, "" = All
  var page = 1;
  var token = 0;          // bumped on every request so a slow, older answer can't overwrite a newer one
  var original = null;    // the page as Zendesk rendered it, kept so "All" can put it back
  var links = [];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* The API wraps matched words in <em>. Keep only those tags; everything else stays escaped text. */
  function snippet(s) { return esc(s).replace(/&lt;(\/?)em&gt;/g, "<$1em>"); }

  function list() { return document.querySelector(".search-results-list"); }
  function heading() { return document.querySelector(".search-results-subheading"); }
  function zendeskPager() { return document.querySelector("nav.pagination, .pagination"); }

  function resultHtml(r) {
    var when = r.edited_at || r.created_at;
    var date = when ? new Date(when).toLocaleDateString(document.documentElement.lang || undefined) : "";
    return '<li><article><header><div class="search-result-title-container"><h2 class="search-result-title">' +
      '<a href="' + esc(r.html_url) + '">' + esc(r.title) + "</a></h2></div></header>" +
      '<div class="search-result-description-container"><p class="search-result-description">' + snippet(r.snippet) + "</p></div>" +
      (date ? '<div class="search-result-meta-container"><span class="meta-data">Last updated ' + esc(date) + "</span></div>" : "") +
      "</article></li>";
  }

  function removeMore() {
    var old = document.getElementById("audience-filter-more");
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  function restore() {
    token++;
    removeMore();
    var ul = list(), h = heading(), pager = zendeskPager();
    if (original && ul) { ul.innerHTML = original.list; if (h) h.textContent = original.heading; }
    if (pager) pager.style.display = "";
  }

  function load(append) {
    var ul = list(), h = heading();
    if (!ul) return;
    var mine = ++token;
    var url = "/api/v2/help_center/articles/search.json?query=" + encodeURIComponent(query) +
      "&label_names=" + encodeURIComponent("audience:" + current) +
      "&per_page=" + PER_PAGE + "&page=" + page + (locale ? "&locale=" + encodeURIComponent(locale) : "");
    fetch(url, { credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error("search " + r.status); return r.json(); })
      .then(function (d) {
        if (mine !== token) return;
        var results = d.results || [];
        var html = results.map(resultHtml).join("");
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
        note.className = "search-result-description";
        note.textContent = "Couldn't apply the audience filter just now. Showing all results.";
        ul.parentNode.insertBefore(note, ul);
        setTimeout(function () { if (note.parentNode) note.parentNode.removeChild(note); }, 6000);
      });
  }

  function mark(value) {
    current = value;
    links.forEach(function (a) {
      var on = a.getAttribute("data-audience") === value;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    });
    var u = new URL(location.href);
    if (value) u.searchParams.set("audience", value); else u.searchParams.delete("audience");
    history.replaceState(null, "", u.toString());
  }

  function choose(value) {
    if (value === current) return;
    mark(value);
    page = 1;
    if (value) load(false); else restore();
  }

  function build() {
    var side = document.querySelector(".search-results-sidebar .sidebar-section");
    var ul = list();
    if (!side || !ul || side.querySelector(".audience-filter")) return;
    original = { list: ul.innerHTML, heading: heading() ? heading().textContent : "" };

    var section = document.createElement("section");
    section.className = "filters-in-section audience-filter";
    section.setAttribute("aria-labelledby", "filter-audience");
    var title = document.createElement("h5");
    title.className = "sidenav-title";
    title.id = "filter-audience";
    title.textContent = "Audience";
    var items = document.createElement("ul");
    items.className = "multibrand-filter-list";
    section.appendChild(title);
    section.appendChild(items);

    [""].concat(AUDIENCES).forEach(function (name) {
      var li = document.createElement("li");
      var a = document.createElement("a");
      a.className = "sidenav-item";
      a.href = "#";
      a.setAttribute("data-audience", name);
      var span = document.createElement("span");
      span.className = "sidenav-subitem filter-name";
      span.textContent = name || "All";
      a.appendChild(span);
      a.addEventListener("click", function (e) { e.preventDefault(); choose(name); });
      links.push(a);
      li.appendChild(a);
      items.appendChild(li);
    });
    side.insertBefore(section, side.firstChild);
    mark("");

    var wanted = qs.get("audience");
    if (wanted) {
      var hit = AUDIENCES.filter(function (n) { return n.toLowerCase() === wanted.toLowerCase(); })[0];
      if (hit) choose(hit);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
