// suggested-friends.js  ->  static/js/suggested-friends.js
// Community page: if the player follows nobody, show the most active players with a Follow button.
// The server decides who is shown (GET /api/suggested-friends returns [] for anyone who already follows
// somebody), and Follow uses the existing POST /follow/<username>.
(function () {
  "use strict";
  var root = document.getElementById("cm");
  var box = document.getElementById("sg");
  var list = document.getElementById("sg-list");
  if (!root || !box || !list) return;

  var CSRF = root.dataset.csrf;
  var PROFILE = root.dataset.profileUrl;            // has "__u__" where the username goes

  function row(p) {
    var li = document.createElement("li");
    li.className = "sg-row";

    var av = document.createElement("span");
    av.setAttribute("aria-hidden", "true");
    if (p.avatar) {                                  // the player's profile picture (address comes from the server)
      av.className = "av av-md";
      av.style.margin = "0";
      var img = document.createElement("img");
      img.src = p.avatar; img.alt = ""; img.loading = "lazy";
      av.appendChild(img);
    } else {                                         // no picture: the old letter circle
      av.className = "sg-av";
      av.textContent = p.username.charAt(0);
    }

    var info = document.createElement("div");
    info.className = "sg-info";
    var name = document.createElement("a");
    name.className = "sg-name";
    name.href = PROFILE.replace("__u__", encodeURIComponent(p.username));
    name.textContent = p.username;                  // textContent: a username can never inject HTML
    var meta = document.createElement("span");
    meta.className = "sg-meta";
    var dot = document.createElement("span");
    dot.className = "sg-dot" + (p.online ? " on" : "");
    var txt = document.createElement("span");
    var d = p.duels_this_week;
    txt.textContent = (p.online ? "Online" : "Offline") + " · " +
      (d > 0 ? d + (d === 1 ? " duel" : " duels") + " this week" : "seen recently");
    meta.append(dot, txt);
    info.append(name, meta);

    var btn = document.createElement("button");
    btn.type = "button"; btn.className = "sg-btn"; btn.textContent = "Follow";
    btn.addEventListener("click", function () { follow(p.username, btn); });

    li.append(av, info, btn);
    return li;
  }

  function showError(msg) {
    var e = box.querySelector(".sg-err");
    if (!e) { e = document.createElement("p"); e.className = "sg-err"; e.setAttribute("role", "alert"); list.before(e); }
    e.textContent = msg;
  }

  async function follow(username, btn) {
    btn.disabled = true; btn.textContent = "Following...";
    try {
      var body = new URLSearchParams({ csrf: CSRF });
      // /follow redirects to the profile page; we don't need that page, so don't follow the redirect
      var res = await fetch("/follow/" + encodeURIComponent(username), {
        method: "POST", body: body, credentials: "same-origin", redirect: "manual",
      });
      if (!(res.ok || res.type === "opaqueredirect")) throw new Error("status " + res.status);
      btn.textContent = "Following"; btn.classList.add("done");
      var err = box.querySelector(".sg-err"); if (err) err.remove();
      var refresh = document.getElementById("refresh");   // reload the feed: it now has this player's posts
      if (refresh) refresh.click();
    } catch (e) {
      btn.disabled = false; btn.textContent = "Follow";
      showError("Couldn't follow " + username + ". Try again.");
    }
  }

  async function load() {
    try {
      var res = await fetch("/api/suggested-friends", { credentials: "same-origin" });
      if (!res.ok) return;
      var data = await res.json();
      var people = data.suggestions || [];
      if (!people.length) return;                    // follows somebody already, or nobody is active yet
      list.replaceChildren.apply(list, people.map(row));
      box.hidden = false;
    } catch (e) { /* the box just stays hidden */ }
  }
  load();
})();
