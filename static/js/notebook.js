/* Bookmark icon + notebook panel (shared by every page that shows a question).
 *
 * Markup:  <button type="button" class="bookmark" data-qid="12" data-saved="0" data-source="duel"></button>
 *   data-qid     the question id the server sent (question_id)
 *   data-saved   "1" if the server said bookmarked, else "0"
 *   data-source  duel | bot | solo | daily  (only a hint: the server checks it)
 *
 * Notebook.init(btn)                  draw the icon and start listening for taps
 * Notebook.set(btn, qid, saved, src)  point the icon at another question (duel.js calls this
 *                                     when the next question arrives)
 * Notebook.editNote(opts)             the note dialog (also used by the Notebook page), see editNote()
 *
 * A tap opens a panel to the right of the icon. Subject, chapter and grade are read from the
 * question itself. The player picks a notebook (or makes a new one with their own name), can
 * add a note, and NOTHING is saved until they press Save. Closing the panel any other way
 * throws the changes away. The panel always shows everything, so it never changes size.
 */
(function () {
  var SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">' +
            '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z" ' +
            'stroke-width="2" stroke-linejoin="round"/></svg>';
  var SUBJECTS = { physics: "Physics", chemistry: "Chemistry", math: "Math" };
  var NOTE_HINT = "Why did you miss it? What should you remember?";
  var PANEL_W = 460, GAP = 32;

  var panel = null, owner = null, ctx = null;
  var dlg = null, dlgOpen = false, dlgParts = null, dlgOpts = null;

  function draw(btn, saved) {
    btn.setAttribute("aria-pressed", saved ? "true" : "false");
    btn.dataset.saved = saved ? "1" : "0";
    var label = saved ? "Notebook options" : "Save to notebook";
    btn.setAttribute("aria-label", label);
    btn.title = label;
    btn.setAttribute("aria-haspopup", "dialog");
  }

  function api(method, url, body) {
    return fetch(url, {
      method: method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, data: d }; });
    });
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ---------------- the note dialog (a real modal box) ----------------
   * Notebook.editNote({ title, value, max, placeholder, saveLabel, onSave, onClose })
   *   onSave(text) is called when the player presses the save button. It returns true (or a
   *   promise of true) to close the box, or a string (or a promise of one) = an error to show.
   */
  function ensureDialog() {
    if (dlg) return dlg;
    dlg = el("dialog", "nb-dialog");
    dlg.setAttribute("aria-labelledby", "nbDlgTitle");
    var body = el("div", "nb-dlg-body");
    var title = el("h3", null, "Your note"); title.id = "nbDlgTitle";
    var ta = el("textarea", "nb-dlg-text");
    ta.setAttribute("aria-labelledby", "nbDlgTitle");
    var foot = el("div", "nb-dlg-foot");
    var err = el("span", "nb-dlg-err"); err.setAttribute("role", "alert");
    var cnt = el("span", "nb-dlg-count");
    foot.appendChild(err); foot.appendChild(cnt);
    var row = el("div", "nb-dlg-btns");
    var cancel = el("button", "navbtn", "Cancel"); cancel.type = "button";
    var save = el("button", "btn nb-dlg-save", "Save"); save.type = "button";
    row.appendChild(cancel); row.appendChild(save);
    body.appendChild(title); body.appendChild(ta); body.appendChild(foot); body.appendChild(row);
    dlg.appendChild(body);
    document.body.appendChild(dlg);
    dlgParts = { title: title, ta: ta, err: err, cnt: cnt, save: save, cancel: cancel };

    ta.addEventListener("input", function () {
      cnt.textContent = ta.value.length + "/" + ta.maxLength; err.textContent = "";
    });
    cancel.addEventListener("click", function () { dlg.close(); });
    dlg.addEventListener("mousedown", function (ev) { if (ev.target === dlg) dlg.close(); });   // the dimmed part
    dlg.addEventListener("close", function () {
      dlgOpen = false;
      var o = dlgOpts; dlgOpts = null;
      if (o && o.onClose) o.onClose();
    });
    ta.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); save.click(); }
    });
    save.addEventListener("click", function () {
      var o = dlgOpts; if (!o) return;
      save.disabled = true; err.textContent = "";
      Promise.resolve(o.onSave(ta.value.trim())).then(function (r) {
        save.disabled = false;
        if (r === true) dlg.close(); else err.textContent = typeof r === "string" ? r : "Couldn't save. Try again.";
      }).catch(function () { save.disabled = false; err.textContent = "Couldn't save. Try again."; });
    });
    return dlg;
  }

  function editNote(o) {
    ensureDialog();
    var p = dlgParts;
    dlgOpts = o;
    p.title.textContent = o.title || "Your note";
    p.ta.maxLength = o.max || 300;
    p.ta.placeholder = o.placeholder || NOTE_HINT;
    p.ta.value = o.value || "";
    p.cnt.textContent = p.ta.value.length + "/" + p.ta.maxLength;
    p.err.textContent = "";
    p.save.textContent = o.saveLabel || "Save";
    p.save.disabled = false;
    dlgOpen = true;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    p.ta.focus();
    p.ta.setSelectionRange(p.ta.value.length, p.ta.value.length);
  }

  /* ---------------- panel shell ---------------- */
  function ensurePanel() {
    if (panel) return panel;
    panel = el("div", "nb-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Save to notebook");
    panel.hidden = true;
    document.body.appendChild(panel);
    document.addEventListener("mousedown", function (ev) {
      if (dlgOpen) return;                         // the note box is open on top: leave the panel alone
      if (!panel.hidden && !panel.contains(ev.target) && !(owner && owner.contains(ev.target))) closePanel();
    });
    document.addEventListener("keydown", function (ev) {
      if (dlgOpen) return;                         // Esc closes the note box first, not the panel
      if (ev.key === "Escape" && !panel.hidden) { var b = owner; closePanel(); if (b) b.focus(); }
    });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return panel;
  }

  /* well to the right of the icon, like a separate box; left of it if there is no room;
     a bottom sheet on a phone */
  function place() {
    if (!panel || panel.hidden || !owner) return;
    var r = owner.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    panel.classList.remove("nb-sheet");
    panel.style.width = "";
    var w = Math.min(PANEL_W, vw - 24);
    if (vw < 640) {
      panel.classList.add("nb-sheet");
      panel.style.left = panel.style.top = "";
      return;
    }
    panel.style.width = w + "px";
    var left;
    if (r.right + GAP + w <= vw - 12) left = r.right + GAP;
    else if (r.left - GAP - w >= 12) left = r.left - GAP - w;
    else left = Math.max(12, vw - w - 12);
    var h = panel.offsetHeight;
    var top = Math.min(Math.max(12, r.top - 8), Math.max(12, vh - h - 12));
    panel.style.left = left + "px";
    panel.style.top = top + "px";
  }

  function closePanel() {
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    if (owner) owner.setAttribute("aria-expanded", "false");
    owner = null; ctx = null;
  }

  /* ---------------- panel content ---------------- */
  function render() {
    var c = ctx, p = panel, entry = c.entry;
    p.textContent = "";

    var head = el("div", "nb-panel-head");
    head.appendChild(el("h3", null, "Save to notebook"));
    var x = el("button", "nb-panel-x", "\u00d7");
    x.type = "button"; x.setAttribute("aria-label", "Close without saving");
    x.addEventListener("click", function () { var b = owner; closePanel(); if (b) b.focus(); });
    head.appendChild(x);
    p.appendChild(head);

    /* subject / chapter / grade: filled in from the question, nothing to choose */
    var q = c.question || {};
    var chips = el("div", "nb-chips");
    if (q.subject) chips.appendChild(el("span", "nb-chip subj", SUBJECTS[q.subject] || q.subject));
    if (q.chapter) chips.appendChild(el("span", "nb-chip", q.chapter));
    if (q.grade) chips.appendChild(el("span", "nb-chip", q.grade + "th grade"));
    if (chips.children.length) {
      p.appendChild(el("p", "nb-label", "From this question"));
      p.appendChild(chips);
    }

    /* notebooks: choose one (nothing is saved yet) */
    p.appendChild(el("p", "nb-label", "Notebook"));
    var list = el("div", "nb-books");
    list.setAttribute("role", "radiogroup");
    list.setAttribute("aria-label", "Notebook");
    var rows = [];
    function mark() {
      rows.forEach(function (r) {
        var on = r.id === c.selected;
        r.btn.classList.toggle("on", on);
        r.btn.setAttribute("aria-checked", on ? "true" : "false");
      });
    }
    c.books.forEach(function (b) {
      var row = el("button", "nb-book");
      row.type = "button";
      row.setAttribute("role", "radio");
      row.appendChild(el("span", "nb-dot"));
      row.appendChild(el("span", "nb-book-name", b.name));
      row.appendChild(el("span", "nb-book-n", String(b.count)));
      row.addEventListener("click", function () { c.selected = b.id; setErr(""); mark(); });
      list.appendChild(row);
      rows.push({ id: b.id, btn: row });
    });
    mark();
    p.appendChild(list);

    /* make a new notebook with your own name */
    var nw = el("div", "nb-new");
    var plus = el("button", "nb-newbtn", "+ New notebook");
    plus.type = "button";
    var form = el("div", "nb-newform"); form.hidden = true;
    var inp = el("input", "nb-newinput");
    inp.type = "text"; inp.maxLength = c.nameMax || 40; inp.placeholder = "Name it, e.g. Rotation mistakes";
    inp.setAttribute("aria-label", "New notebook name");
    var mk = el("button", "navbtn nb-create", "Create");
    mk.type = "button";
    form.appendChild(inp); form.appendChild(mk);
    plus.addEventListener("click", function () { plus.hidden = true; form.hidden = false; inp.focus(); });
    function create() {
      var name = inp.value.trim();
      if (!name) { setErr("Give it a name."); inp.focus(); return; }
      mk.disabled = true; setErr("");
      api("POST", "/api/notebooks", { name: name }).then(function (res) {
        if (ctx !== c) return;
        if (res.status === 201 && res.data.notebook) {
          c.books.push(res.data.notebook);
          c.selected = res.data.notebook.id;        // only picks it: the question is saved with the Save button
          render();
        } else {
          mk.disabled = false;
          setErr(res.status === 409 ? (res.data.error === "full" ? "You have too many notebooks." : "You already have a notebook with that name.")
                                    : "Couldn't create it. Try again.");
        }
      }).catch(function () { mk.disabled = false; setErr("Couldn't create it. Try again."); });
    }
    mk.addEventListener("click", create);
    inp.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); create(); } });
    nw.appendChild(plus); nw.appendChild(form);
    p.appendChild(nw);

    /* the note: a button that opens a dialog box */
    var noteRow = el("div", "nb-noterow");
    var nbtn = el("button", "nb-notebtn");
    nbtn.type = "button";
    nbtn.setAttribute("aria-haspopup", "dialog");
    var nstate = el("span", "nb-notestate");
    function noteLabel() {
      nbtn.textContent = c.note ? "Edit note" : "Add a note";
      nstate.textContent = c.note ? "\u2713 Note added" : "";
    }
    noteLabel();
    nbtn.addEventListener("click", function () {
      editNote({
        title: "Your note", value: c.note, max: c.noteMax, placeholder: NOTE_HINT, saveLabel: "Done",
        onSave: function (v) { c.note = v; noteLabel(); return true; },        // kept until Save is pressed
        onClose: function () { if (ctx === c) nbtn.focus(); }
      });
    });
    noteRow.appendChild(nbtn); noteRow.appendChild(nstate);
    p.appendChild(noteRow);

    var err = el("p", "nb-err"); err.setAttribute("role", "alert");
    c.errEl = err;
    p.appendChild(err);

    /* Save is the only thing that saves */
    var acts = el("div", "nb-actrow");
    var cancel = el("button", "navbtn nb-cancel", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", function () { var b = owner; closePanel(); if (b) b.focus(); });
    var save = el("button", "btn nb-save", entry ? "Save changes" : "Save");
    save.type = "button";
    save.addEventListener("click", function () { saveAll(save); });
    acts.appendChild(cancel); acts.appendChild(save);
    p.appendChild(acts);
    p.appendChild(el("p", "nb-hint", "Nothing is saved until you press Save."));

    if (entry) {
      var rm = el("button", "nb-remove", "Remove from notebook");
      rm.type = "button";
      rm.addEventListener("click", function () {
        rm.disabled = true;
        var b = owner, qid = c.qid;
        api("POST", "/api/notebook/toggle", { question_id: qid, saved: false }).then(function (res) {
          if (res.status === 200 && res.data.saved === false) {
            if (b && parseInt(b.dataset.qid, 10) === qid) draw(b, false);
            closePanel();
            if (b) b.focus();
          } else rm.disabled = false;
        }).catch(function () { rm.disabled = false; });
      });
      p.appendChild(rm);
    }
    place();
  }

  function setErr(msg) { if (ctx && ctx.errEl) ctx.errEl.textContent = msg; }

  /* the Save button: put the question in the chosen notebook, then store the note */
  function saveAll(btn) {
    var c = ctx;
    if (!c) return;
    if (c.selected == null) { setErr("Pick a notebook first."); return; }
    btn.disabled = true; setErr("");
    var label = btn.textContent;
    btn.textContent = "Saving...";
    function fail(msg) { if (ctx !== c) return; btn.disabled = false; btn.textContent = label; setErr(msg); }
    function done() {
      if (ctx !== c) return;
      var b = owner;
      if (b) draw(b, true);
      btn.textContent = "Saved \u2713";
      setTimeout(function () { if (ctx === c) { closePanel(); if (b) b.focus(); } }, 500);
    }
    api("POST", "/api/notebook/toggle",
        { question_id: c.qid, saved: true, notebook_id: c.selected, source: owner && owner.dataset.source || undefined })
      .then(function (res) {
        if (ctx !== c) return;
        if (res.status !== 200 || !res.data.entry) {
          fail(res.status === 409 ? "Your notebooks are full (500 questions)." :
               res.status === 404 ? "This question can't be saved." : "Couldn't save. Try again.");
          return;
        }
        c.entry = res.data.entry;
        if ((c.note || "") === (c.entry.note || "")) return done();
        return api("POST", "/api/notebook/" + c.entry.id + "/note", { note: c.note }).then(function (r2) {
          if (r2.status === 200) { c.entry.note = r2.data.note; done(); }
          else fail("The question is saved, but the note wasn't. Press Save again.");
        });
      }).catch(function () { fail("Couldn't save. Try again."); });
  }

  function openPanel(btn) {
    ensurePanel();
    if (owner && owner !== btn) closePanel();
    owner = btn;
    btn.setAttribute("aria-expanded", "true");
    var qid = parseInt(btn.dataset.qid, 10);
    ctx = { qid: qid, entry: null, books: [], question: null, selected: null, note: "", noteMax: 300 };
    var c = ctx;
    panel.hidden = false;
    panel.textContent = "";
    panel.appendChild(el("p", "nb-hint", "Loading..."));
    place();
    api("GET", "/api/notebook/question/" + qid).then(function (res) {
      if (ctx !== c) return;
      if (res.status === 200) {
        c.entry = res.data.entry; c.books = res.data.notebooks || []; c.question = res.data.question;
        c.nameMax = res.data.name_max; c.noteMax = res.data.note_max || 300;
        c.selected = c.entry ? c.entry.notebook_id : null;
        c.note = c.entry && c.entry.note || "";
        draw(btn, !!c.entry);
        render();
      } else {
        panel.textContent = "";
        panel.appendChild(el("p", "nb-hint", res.status === 404 ? "This question can't be saved." : "Couldn't load. Try again."));
        place();
      }
    }).catch(function () {
      if (ctx !== c) return;
      panel.textContent = ""; panel.appendChild(el("p", "nb-hint", "Couldn't load. Try again.")); place();
    });
  }

  /* ---------------- bookmark button ---------------- */
  function init(btn) {
    if (btn.dataset.nbReady) return;
    btn.dataset.nbReady = "1";
    if (!btn.querySelector("svg")) btn.insertAdjacentHTML("afterbegin", SVG);
    draw(btn, btn.dataset.saved === "1");
    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      if (!btn.dataset.qid) return;
      if (owner === btn && panel && !panel.hidden) closePanel(); else openPanel(btn);
    });
  }

  function set(btn, qid, saved, source) {
    init(btn);
    if (owner === btn && String(qid) !== btn.dataset.qid) closePanel();   // new question: old panel is stale
    btn.dataset.qid = qid == null ? "" : String(qid);
    if (source) btn.dataset.source = source;
    btn.hidden = qid == null;
    draw(btn, !!saved);
  }

  function initAll() {
    document.querySelectorAll(".bookmark[data-qid]").forEach(init);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initAll);
  else initAll();

  window.Notebook = { init: init, set: set, initAll: initAll, editNote: editNote };
})();
