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

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
