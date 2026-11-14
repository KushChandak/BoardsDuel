/* Bookmark icon for the mistakes notebook (shared by every page that shows a question).
 *
 * Markup:  <button type="button" class="bookmark" data-qid="12" data-saved="0" data-source="duel"></button>
 *   data-qid     the question id the server sent (question_id)
 *   data-saved   "1" if the server said bookmarked, else "0"
 *   data-source  duel | bot | solo | daily  (only a hint: the server checks it)
 *
 * Notebook.init(btn)                  draw the icon and start listening for taps
 * Notebook.set(btn, qid, saved, src)  point the icon at another question (duel.js calls this
 *                                     when the next question arrives)
 * A tap flips the icon at once and tells the server in the background. The request carries
 * the state we WANT (saved: true/false), so a retry can never flip it back by mistake.
 * If the server says no, the icon goes back and its tooltip says why.
 */
(function () {
  var SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">' +
            '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z" ' +
            'stroke-width="2" stroke-linejoin="round"/></svg>';

  function draw(btn, saved) {
    btn.setAttribute("aria-pressed", saved ? "true" : "false");
    btn.dataset.saved = saved ? "1" : "0";
    var label = saved ? "Remove from notebook" : "Save to notebook";
    btn.setAttribute("aria-label", label);
    btn.title = label;
  }

  function send(qid, saved, source) {
    return fetch("/api/notebook/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question_id: qid, saved: saved, source: source || undefined })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, data: d }; });
    });
  }

  function init(btn) {
    if (btn.dataset.nbReady) return;
    btn.dataset.nbReady = "1";
    if (!btn.querySelector("svg")) btn.insertAdjacentHTML("afterbegin", SVG);
    draw(btn, btn.dataset.saved === "1");
    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      if (btn.dataset.busy === "1" || !btn.dataset.qid) return;
      var qid = parseInt(btn.dataset.qid, 10);
      var was = btn.dataset.saved === "1";
      draw(btn, !was);                                   // flip now, tell the server after
      btn.dataset.busy = "1";
      send(qid, !was, btn.dataset.source).then(function (res) {
        // the question may have changed while we were waiting (the next duel question)
        var same = parseInt(btn.dataset.qid, 10) === qid;
        if (res.status === 200 && res.data && typeof res.data.saved === "boolean") {
          if (same) draw(btn, res.data.saved);
        } else if (same) {
          draw(btn, was);                                // not saved: put the icon back
          btn.title = res.status === 409 ? "Your notebook is full" :
                      res.status === 404 ? "This question can't be saved" : "Couldn't save. Try again.";
        }
      }).catch(function () {
        if (parseInt(btn.dataset.qid, 10) === qid) { draw(btn, was); btn.title = "Couldn't save. Try again."; }
      }).then(function () { btn.dataset.busy = "0"; });
    });
  }

  function set(btn, qid, saved, source) {
    init(btn);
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

  window.Notebook = { init: init, set: set, initAll: initAll };
})();
