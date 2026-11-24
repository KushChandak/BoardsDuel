// "No opponent found" popup for random-opponent lobbies.
// After WAIT_SECONDS with nobody joining, ask the player what to do:
//   Practice solo          -> close the lobby, go to the practice page
//   Bring a friend         -> go to the home page (the lobby is NOT closed by this button)
//   Change duel settings   -> close the lobby, go to the home page
//   Keep waiting           -> close the popup, nothing else happens
// lobby.js keeps its socket open the whole time, so if an opponent joins while the popup is
// open the player is still taken to the duel.
//
// This file works on its own: if lobby.html has no popup markup, it builds one.
// To test without waiting: open the lobby page with  #prompt-test  on the end of the
// address (it then shows after 1 second, even in a friend lobby).
(function () {
  var WAIT_SECONDS = 20;          // how long to wait before asking (change this one number)

  function log(msg) { try { console.log("[lobby-prompt] " + msg); } catch (err) { /* ignore */ } }

  function buildDialog() {
    var style = document.createElement("style");
    style.textContent =
      "#noOpponentDialog{width:min(460px,calc(100% - 32px));padding:28px;background:var(--surface,#171b22);" +
      "color:var(--text,#f2f4f7);border:1px solid var(--border-strong,#3a4250);border-radius:16px;" +
      "font-family:var(--font-body,sans-serif);text-align:center}" +
      "#noOpponentDialog::backdrop{background:rgba(0,0,0,.65)}" +
      "#noOpponentDialog h2{margin:0 0 12px}" +
      "#noOpponentDialog p{margin:0;color:var(--muted,#9aa4b2)}" +
      "#noOpponentDialog .dlg-actions{display:flex;flex-direction:column;gap:10px;margin:24px 0 16px}" +
      "#noOpponentDialog .dlg-actions .btn{width:100%}" +
      "#noOpponentDialog .dlg-note{font-size:16px}";
    document.head.appendChild(style);

    var d = document.createElement("dialog");
    d.id = "noOpponentDialog";
    d.setAttribute("aria-labelledby", "npTitle");
    d.innerHTML =
      '<h2 id="npTitle">No opponent yet</h2>' +
      "<p>Nobody is looking for a duel with these settings right now. What would you like to do?</p>" +
      '<div class="dlg-actions">' +
      '<button id="npPractice" class="btn" type="button">Practice solo for now</button>' +
      '<button id="npFriend" class="btn ghost" type="button">Bring a friend</button>' +
      '<button id="npSettings" class="btn ghost" type="button">Change duel settings</button>' +
      '<button id="npStay" class="btn ghost" type="button">Keep waiting</button>' +
      "</div>" +
      '<p class="dlg-note">Practice solo and Change duel settings both close this lobby.</p>';
    document.body.appendChild(d);
    return d;
  }

  function init() {
    var dlg = document.getElementById("noOpponentDialog");
    var urls, isPublic;

    if (dlg && dlg.dataset.api) {                       // markup from lobby.html
      urls = { api: dlg.dataset.api, leave: dlg.dataset.leave, duel: dlg.dataset.duel,
               practice: dlg.dataset.practice, home: dlg.dataset.home };
      isPublic = dlg.dataset.public === "1";
    } else {                                            // no markup: work it out from the page
      var code = (typeof CODE !== "undefined") ? CODE : null;
      if (!code) { log("stopped: no lobby code on this page"); return; }
      urls = { api: "/api/lobby/" + code, leave: "/lobby/" + code + "/leave", duel: "/duel/" + code,
               practice: "/practice", home: "/home" };
      isPublic = !document.querySelector(".code");      // a friend lobby shows its 4-digit code
      if (dlg) dlg.remove();
      dlg = buildDialog();
    }

    var testNow = window.location.hash === "#prompt-test";
    if (!isPublic && !testNow) { log("friend lobby: no popup"); return; }
    if (typeof dlg.showModal !== "function") { log("stopped: this browser has no <dialog>"); return; }

    var buttons = dlg.querySelectorAll("button");
    var leaving = false;
    var delay = testNow ? 1 : WAIT_SECONDS;
    log("random-opponent lobby: popup in " + delay + " seconds");

    setTimeout(function () {
      if (!leaving && !dlg.open) { log("showing popup"); dlg.showModal(); }
    }, delay * 1000);

    document.getElementById("npStay").addEventListener("click", function () {
      dlg.close();                                      // Esc does the same
    });
    document.getElementById("npPractice").addEventListener("click", function () {
      leaveThen(urls.practice, true);
    });
    document.getElementById("npSettings").addEventListener("click", function () {
      leaveThen(urls.home, true);
    });
    document.getElementById("npFriend").addEventListener("click", function () {
      leaveThen(urls.home, false);                      // only goes to the home page
    });

    // closeLobby = true: delete the waiting lobby first. false: just go.
    async function leaveThen(target, closeLobby) {
      if (leaving) return;
      leaving = true;
      buttons.forEach(function (b) { b.disabled = true; });

      // Someone may have joined a moment ago. Then there is a duel to play, not a lobby to close.
      try {
        var r = await fetch(urls.api);
        var d = await r.json();
        if (d && d.status && d.status !== "waiting") {
          window.location.href = urls.duel;
          return;
        }
      } catch (err) { /* could not check: carry on and leave */ }

      if (closeLobby) {
        try {
          await fetch(urls.leave, { method: "POST" });  // deletes the waiting lobby
        } catch (err) { /* the lobby goes stale by itself and is never matched again */ }
      }
      window.location.href = target;
    }
  }

  init();
})();