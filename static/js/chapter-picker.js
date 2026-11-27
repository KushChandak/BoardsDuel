/* Chapter picker: button + wide side panel, multi-select.
   It reads and writes the hidden <select id="chapter" multiple>; practice.js reads the same select,
   so the two always agree. Nothing ticked (the "" option) = all chapters. */
(function () {
  var sel = document.getElementById("chapter");
  var host = document.getElementById("chapterPicker");
  if (!sel || !host) return;

  var CHECK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7"/></svg>';
  var SEARCH = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 3.8 3.8"/></svg>';
  var X = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg>';
  var BOOK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>';
  var ARROW = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3l5 5-5 5"/></svg>';

  host.innerHTML =
    '<button type="button" class="cp-trigger" id="cpTrigger" aria-haspopup="dialog" aria-expanded="false">' +
      '<span class="cp-t-ico">' + BOOK + '</span>' +
      '<span class="cp-t-main"><small>Chapters</small><span id="cpCurrent">Loading...</span></span>' +
      '<span class="cp-t-badge" id="cpBadge" hidden></span>' +
      '<span class="cp-t-go"><span>Choose</span>' + ARROW + '</span>' +
    '</button>';
  var trigger = host.querySelector("#cpTrigger"), current = host.querySelector("#cpCurrent"), badge = host.querySelector("#cpBadge");

  var root = document.createElement("div");
  root.innerHTML =
    '<div class="cp-back" id="cpBack"></div>' +
    '<aside class="cp-drawer" id="cpDrawer" role="dialog" aria-modal="true" aria-labelledby="cpTitle" aria-hidden="true">' +
      '<div class="cp-head"><div><h2 id="cpTitle">Choose chapters</h2><p class="cp-sub" id="cpSub"></p></div>' +
        '<button type="button" class="cp-x" id="cpClose" aria-label="Close">' + X + '</button></div>' +
      '<div class="cp-search">' + SEARCH + '<input type="search" id="cpQ" placeholder="Search chapters" autocomplete="off" aria-label="Search chapters"></div>' +
      '<div class="cp-list" id="cpList" role="group" aria-label="Chapters"></div>' +
      '<div class="cp-foot"><div class="cp-foot-info" id="cpInfo"></div><button type="button" class="cp-done" id="cpDone">Done</button></div>' +
    '</aside>';
  document.body.appendChild(root);
  var back = root.querySelector("#cpBack"), drawer = root.querySelector("#cpDrawer"),
      list = root.querySelector("#cpList"), q = root.querySelector("#cpQ"), sub = root.querySelector("#cpSub"),
      info = root.querySelector("#cpInfo"), closeBtn = root.querySelector("#cpClose"), done = root.querySelector("#cpDone");

  var items = [], lastSig = "";

  // "units_dimensions" -> "Units Dimensions" (display only; the raw value is what the server gets)
  function prettyChapter(name) {
    return String(name).replace(/_/g, " ").replace(/(^|\s)(\S)/g, function (m, sp, c) { return sp + c.toUpperCase(); });
  }

  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function parse(o, i) {
    var t = (o.textContent || "").trim();
    var m = t.match(/^(.*?)\s*[\(\[]\s*(\d+)\s*(?:questions?|qs?)?\s*[\)\]]\s*$/i) ||
            t.match(/^(.*?)\s*[-\u2013\u2014:]\s*(\d+)\s*(?:questions?|qs?)?\s*$/i);
    return { i: i, value: o.value, name: o.value === "" ? (m ? m[1] : t) : prettyChapter(m ? m[1] : t), count: m ? +m[2] : null, all: o.value === "" };
  }
  function pickedChapters() { return items.filter(function (x) { return !x.all && sel.options[x.i].selected; }); }

  function build() {
    items = Array.prototype.map.call(sel.options, parse);
    var sig = items.map(function (x) { return x.value; }).join("|");
    if (sig !== lastSig) { q.value = ""; lastSig = sig; }
    render();
  }

  function render() {
    var chapters = items.filter(function (x) { return !x.all; });
    var picked = pickedChapters();
    trigger.disabled = sel.disabled || !items.length;

    // trigger text
    if (!items.length) { current.textContent = "Loading..."; badge.hidden = true; }
    else if (!picked.length) { current.textContent = "All chapters"; badge.hidden = true; }
    else {
      current.textContent = picked.map(function (x) { return x.name; }).join(", ");
      badge.textContent = picked.length; badge.hidden = picked.length < 2;
    }

    if (!items.length) {
      list.innerHTML = '<div class="cp-skel"></div><div class="cp-skel"></div><div class="cp-skel"></div><div class="cp-skel"></div>';
      sub.textContent = ""; info.textContent = "";
      return;
    }

    var term = q.value.trim().toLowerCase();
    var shown = chapters.filter(function (x) { return !term || x.name.toLowerCase().indexOf(term) > -1; });
    sub.textContent = "Tick one or more. Questions are split equally between them.";

    info.innerHTML = picked.length
      ? '<strong>' + picked.length + (picked.length === 1 ? ' chapter' : ' chapters') + ' selected</strong>'
      : '<strong>All chapters</strong>Questions come from everywhere';

    function row(x, on) {
      var name = x.all ? esc(x.name.replace(/\s*\(.*$/, "") || "All chapters") + "<small>Mix questions from every chapter</small>" : esc(x.name);
      return '<button type="button" class="cp-row' + (x.all ? " cp-all" : "") + '" role="checkbox" aria-checked="' + on +
             '" data-i="' + x.i + '"><span class="cp-box">' + CHECK + '</span><span class="cp-name">' + name + '</span>' +
             '</button>';
    }

    var out = "";
    items.forEach(function (x) { if (x.all && !term) out += row(x, !picked.length); });
    if (shown.length) {
      out += '<div class="cp-sep"><span>' + (term ? shown.length + ' of ' + chapters.length : chapters.length + ' chapters') + '</span>' +
             '<span>' + (shown.length ? '<button type="button" class="cp-link" data-act="all">Select ' + (term ? 'these' : 'all') + '</button>' : '') +
             (picked.length ? '<button type="button" class="cp-link" data-act="clear">Clear</button>' : '') + '</span></div>';
      shown.forEach(function (x) { out += row(x, sel.options[x.i].selected); });
    } else {
      out += '<div class="cp-empty">No chapter matches \u201c' + esc(q.value.trim()) + '\u201d.</div>';
    }
    var top = list.scrollTop;
    list.innerHTML = out;
    list.scrollTop = top;
  }

  // write the selection to the select, then let practice.js know
  function commit(changeFn) {
    changeFn();
    var any = items.some(function (x) { return !x.all && sel.options[x.i].selected; });
    items.forEach(function (x) { if (x.all) sel.options[x.i].selected = !any; });   // nothing ticked = All chapters
    sel.dispatchEvent(new Event("input", { bubbles: true }));
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    render();
  }
  function toggle(i) {
    commit(function () {
      if (items[i].all) items.forEach(function (x) { if (!x.all) sel.options[x.i].selected = false; });
      else sel.options[i].selected = !sel.options[i].selected;
    });
  }
  function setMany(on) {
    var term = q.value.trim().toLowerCase();
    commit(function () {
      items.forEach(function (x) {
        if (x.all) return;
        if (!on) sel.options[x.i].selected = false;
        else if (!term || x.name.toLowerCase().indexOf(term) > -1) sel.options[x.i].selected = true;
      });
    });
  }

  function open() {
    if (trigger.disabled) return;
    root.classList.add("cp-open");
    document.body.classList.add("cp-lock");
    drawer.setAttribute("aria-hidden", "false");
    trigger.setAttribute("aria-expanded", "true");
    render();
    var on = list.querySelector('.cp-row:not(.cp-all)[aria-checked="true"]');
    if (on) on.scrollIntoView({ block: "center" });
    setTimeout(function () { (matchMedia("(pointer: fine)").matches ? q : done).focus({ preventScroll: true }); }, 60);
  }
  function close() {
    root.classList.remove("cp-open");
    document.body.classList.remove("cp-lock");
    drawer.setAttribute("aria-hidden", "true");
    trigger.setAttribute("aria-expanded", "false");
    trigger.focus();
  }

  trigger.addEventListener("click", open);
  back.addEventListener("click", close);
  closeBtn.addEventListener("click", close);
  done.addEventListener("click", close);
  list.addEventListener("click", function (e) {
    var act = e.target.closest("[data-act]");
    if (act) { setMany(act.dataset.act === "all"); return; }
    var b = e.target.closest(".cp-row"); if (b) toggle(+b.dataset.i);
  });
  q.addEventListener("input", render);
  q.addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown") { e.preventDefault(); var r = list.querySelector(".cp-row"); if (r) r.focus(); }
    if (e.key === "Enter") { e.preventDefault(); var f = list.querySelector(".cp-row:not(.cp-all)"); if (f) toggle(+f.dataset.i); }
  });
  list.addEventListener("keydown", function (e) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    var rows = Array.prototype.slice.call(list.querySelectorAll(".cp-row"));
    var at = rows.indexOf(document.activeElement); if (at < 0) return;
    e.preventDefault();
    if (e.key === "ArrowUp" && at === 0) { q.focus(); return; }
    var next = rows[Math.min(rows.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) next.focus();
  });
  document.addEventListener("keydown", function (e) {
    if (!root.classList.contains("cp-open")) return;
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key === "Tab") {                               // keep Tab inside the panel
      var f = Array.prototype.filter.call(drawer.querySelectorAll("button, input"), function (el) { return !el.disabled; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (!drawer.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // practice.js refills the select when the subject or syllabus changes (and restores the selection)
  new MutationObserver(build).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
  build();
})();