/* Boards Duel: Community tab.
   Everything a player wrote is put on the page with textContent (never innerHTML). */
(function () {
  "use strict";
  var root = document.getElementById("cm");
  if (!root) return;

  var ME = root.dataset.me;
  var CSRF = root.dataset.csrf;
  var COMMENT_MAX = parseInt(root.dataset.commentMax, 10) || 300;
  var PROFILE_URL = root.dataset.profileUrl;
  var MY_PROFILE_URL = root.dataset.myProfileUrl;

  var el = function (id) { return document.getElementById(id); };
  var feedList = el("feed-list"), feedEmpty = el("feed-empty"), feedLoading = el("feed-loading");
  var feedMore = el("feed-more"), errorBox = el("cm-error");
  var notesList = el("notes-list"), notesEmpty = el("notes-empty"), notesLoading = el("notes-loading");
  var notesCount = el("notes-count");
  var tabFeed = el("tab-feed"), tabNotes = el("tab-notes");
  var panelFeed = el("panel-feed"), panelNotes = el("panel-notes");

  var lastId = null;          // id of the oldest post on the page (for ?before=)
  var hasMore = false;
  var loadingFeed = false;
  var posts = {};             // id -> post element

  /* ---------- small helpers ---------- */
  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.hidden = !msg;
  }

  function api(method, url, body) {
    var opts = { method: method, headers: { "X-CSRF-Token": CSRF }, credentials: "same-origin" };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    return fetch(url, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        return { ok: r.ok, status: r.status, data: data };
      });
    });
  }

  function ago(s) {
    if (s < 60) return "just now";
    var m = Math.floor(s / 60);
    if (m < 60) return m + " min ago";
    var h = Math.floor(m / 60);
    if (h < 24) return h + (h === 1 ? " hour ago" : " hours ago");
    var d = Math.floor(h / 24);
    return d + (d === 1 ? " day ago" : " days ago");
  }

  function title(s) {
    s = String(s || "");
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
  }

  function profileLink(name) {
    var a = node("a", null, name === ME ? "You" : name);
    a.href = name === ME ? MY_PROFILE_URL : PROFILE_URL.replace("__u__", encodeURIComponent(name));
    return a;
  }

  function setBadge(n) {
    notesCount.textContent = n > 99 ? "99+" : String(n);
    notesCount.hidden = !(n > 0);
    document.querySelectorAll("[data-community-badge]").forEach(function (b) {
      b.textContent = n > 99 ? "99+" : String(n);
      b.hidden = !(n > 0);
    });
  }

  /* ---------- feed ---------- */
  // a round profile picture (the address comes from the server); null when there is none
  function avatar(url, size) {
    if (!url) return null;
    var a = node("span", "av av-" + size);
    a.setAttribute("aria-hidden", "true");
    var i = document.createElement("img");
    i.src = url; i.alt = ""; i.loading = "lazy";
    a.appendChild(i);
    return a;
  }

  function markFor(p) {
    var m = node("div", "cm-mark");
    m.setAttribute("aria-hidden", "true");
    if (p.kind === "league_up" && p.detail && typeof p.detail.to_tier === "number"
        && document.getElementById("lg-" + p.detail.to_tier)) {
      var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 64 72");
      svg.setAttribute("class", "lg-icon lg-" + p.detail.to_tier);
      var use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      use.setAttribute("href", "#lg-" + p.detail.to_tier);
      svg.appendChild(use);
      m.appendChild(svg);
    } else {
      var pic = avatar(p.actor_avatar, "md");
      if (pic) { pic.classList.add("cm-pic"); if (p.kind === "duel_win") pic.classList.add("win"); return pic; }
      if (p.kind === "duel_win") m.classList.add("win");
      m.textContent = p.actor.charAt(0).toUpperCase();
    }
    return m;
  }

  function postLine(p) {
    var line = node("p", "cm-line");
    var d = p.detail || {};
    line.appendChild(profileLink(p.actor));
    if (p.kind === "duel_win") {
      line.appendChild(document.createTextNode(p.mine ? " beat " : " just beat "));
      line.appendChild(profileLink(p.other_user));
      line.appendChild(document.createTextNode(" in a duel!"));
    } else if (p.kind === "league_up") {
      line.appendChild(document.createTextNode(
        d.league ? " moved up to the " + d.league + " league!" : " moved up a league!"));
    } else {
      line.appendChild(document.createTextNode(" has news."));
    }
    return line;
  }

  function postMeta(p) {
    var meta = node("p", "cm-meta");
    var d = p.detail || {};
    if (p.kind === "duel_win") {
      if (d.subject) meta.appendChild(document.createTextNode(title(d.subject) + ", score "));
      else meta.appendChild(document.createTextNode("Score "));
      meta.appendChild(node("span", "cm-score", d.score || ""));
      meta.appendChild(document.createTextNode(", " + ago(p.age_seconds)));
    } else {
      meta.textContent = ago(p.age_seconds);
    }
    return meta;
  }

  function buildPost(p) {
    var li = node("li", "cm-post");
    li.id = "post-" + p.id;

    var head = node("div", "cm-head");
    head.appendChild(markFor(p));
    var body = node("div", "cm-body");
    body.appendChild(postLine(p));
    body.appendChild(postMeta(p));
    head.appendChild(body);
    li.appendChild(head);

    var actions = node("div", "cm-actions");
    var cheerBtn = null, cheerStatic = null;
    if (p.mine) {
      cheerStatic = node("span", "cm-static");
      actions.appendChild(cheerStatic);
    } else {
      cheerBtn = node("button", "cm-btn");
      cheerBtn.type = "button";
      actions.appendChild(cheerBtn);
    }
    var cmtBtn = node("button", "cm-btn quiet");
    cmtBtn.type = "button";
    cmtBtn.setAttribute("aria-expanded", "false");
    actions.appendChild(cmtBtn);
    li.appendChild(actions);

    var state = { cheers: p.cheers, cheered: p.i_cheered, comments: p.comments, thread: null };

    function paint() {
      if (cheerBtn) {
        cheerBtn.textContent = (state.cheered ? "Congratulated" : "Congratulate") +
          (state.cheers ? " (" + state.cheers + ")" : "");
        cheerBtn.classList.toggle("on", state.cheered);
        cheerBtn.setAttribute("aria-pressed", state.cheered ? "true" : "false");
      } else {
        cheerStatic.textContent = state.cheers === 1 ? "1 congratulation" :
          state.cheers + " congratulations";
      }
      cmtBtn.textContent = state.comments === 1 ? "1 comment" :
        state.comments ? state.comments + " comments" : "Comment";
    }
    paint();

    if (cheerBtn) {
      cheerBtn.addEventListener("click", function () {
        cheerBtn.disabled = true;
        showError("");
        api("POST", "/api/feed/" + p.id + "/cheer").then(function (r) {
          if (r.ok) { state.cheered = r.data.cheered; state.cheers = r.data.cheers; }
          else showError(r.status === 404 ? "That post is no longer available." : "Couldn't save your congratulation. Try again.");
          paint();
        }).catch(function () {
          showError("No connection. Try again.");
        }).then(function () { cheerBtn.disabled = false; });
      });
    }

    cmtBtn.addEventListener("click", function () {
      if (state.thread) {
        var open = state.thread.hidden;
        state.thread.hidden = !open;
        cmtBtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) state.input.focus();
        return;
      }
      openThread(li, p.id, state, cmtBtn, paint);
    });

    posts[p.id] = li;
    return li;
  }

  /* ---------- comments ---------- */
  function commentItem(c, onDelete) {
    var li = node("li", "cm-comment");
    var wrap = node("div");
    var pic = avatar(c.avatar, "xs");
    if (pic) wrap.appendChild(pic);
    wrap.appendChild(profileLink(c.username));
    wrap.appendChild(document.createTextNode(c.body));      // plain text only
    wrap.appendChild(node("time", null, ago(c.age_seconds)));
    li.appendChild(wrap);
    if (c.mine) {
      var del = node("button", "cm-del", "Delete");
      del.type = "button";
      del.addEventListener("click", function () {
        del.disabled = true;
        api("POST", "/api/feed/comments/" + c.id + "/delete").then(function (r) {
          if (r.ok || r.status === 404) { li.remove(); onDelete(); }
          else del.disabled = false;
        }).catch(function () { del.disabled = false; });
      });
      li.appendChild(del);
    }
    return li;
  }

  function openThread(li, postId, state, cmtBtn, paint) {
    var thread = node("div", "cm-thread");
    var list = node("ul", "cm-comments");
    var none = node("p", "cm-none", "Loading comments...");
    thread.appendChild(none);
    thread.appendChild(list);

    var form = node("div", "cm-form");
    var input = node("input");
    input.type = "text";
    input.maxLength = COMMENT_MAX;
    input.placeholder = "Write a comment";
    input.setAttribute("aria-label", "Write a comment");
    input.autocomplete = "off";
    var send = node("button", "btn", "Post");
    send.type = "button";
    var counter = node("small", null, "0 / " + COMMENT_MAX);
    var msg = node("p", "cm-msg");
    msg.hidden = true;
    form.appendChild(input);
    form.appendChild(send);
    form.appendChild(counter);
    form.appendChild(msg);
    thread.appendChild(form);
    li.appendChild(thread);

    state.thread = thread;
    state.input = input;
    cmtBtn.setAttribute("aria-expanded", "true");

    function syncEmpty() {
      none.textContent = "No comments yet. Be the first.";
      none.hidden = list.children.length > 0;
    }
    function recount() {
      state.comments = list.children.length;
      paint();
      syncEmpty();
    }

    api("GET", "/api/feed/" + postId + "/comments").then(function (r) {
      if (!r.ok) { none.textContent = "Couldn't load comments."; return; }
      r.data.comments.forEach(function (c) { list.appendChild(commentItem(c, recount)); });
      state.comments = Math.max(state.comments, list.children.length);
      paint();
      syncEmpty();
    }).catch(function () { none.textContent = "Couldn't load comments."; });

    input.addEventListener("input", function () {
      counter.textContent = input.value.length + " / " + COMMENT_MAX;
      counter.classList.toggle("over", input.value.length > COMMENT_MAX);
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); submit(); }
    });
    send.addEventListener("click", submit);

    function submit() {
      var text = input.value.trim();
      if (!text || send.disabled) return;
      send.disabled = true;
      msg.hidden = true;
      api("POST", "/api/feed/" + postId + "/comment", { body: text }).then(function (r) {
        if (r.ok && r.data.comment) {
          list.appendChild(commentItem(r.data.comment, recount));
          input.value = "";
          counter.textContent = "0 / " + COMMENT_MAX;
          recount();
          return;
        }
        var res = r.data && r.data.result;
        msg.textContent =
          res === "slow_down" ? "Wait a few seconds before commenting again." :
          res === "limit" ? "You've reached the hourly comment limit. Try again later." :
          r.status === 404 ? "That post is no longer available." :
          "Couldn't post your comment. Check the length and try again.";
        msg.hidden = false;
      }).catch(function () {
        msg.textContent = "No connection. Try again.";
        msg.hidden = false;
      }).then(function () { send.disabled = false; });
    }
    input.focus();
  }

  /* ---------- loading the feed ---------- */
  function loadFeed(reset) {
    if (loadingFeed) return Promise.resolve();
    loadingFeed = true;
    showError("");
    feedLoading.hidden = false;
    feedMore.hidden = true;
    if (reset) {
      feedList.textContent = "";
      posts = {};
      lastId = null;
      feedEmpty.hidden = true;
    }
    var url = "/api/feed" + (lastId ? "?before=" + lastId : "");
    return api("GET", url).then(function (r) {
      if (!r.ok) throw new Error("bad");
      r.data.posts.forEach(function (p) {
        feedList.appendChild(buildPost(p));
        lastId = p.id;
      });
      hasMore = !!r.data.has_more;
      feedEmpty.hidden = feedList.children.length > 0;
    }).catch(function () {
      showError("Couldn't load the feed. Check your connection and press Refresh.");
    }).then(function () {
      loadingFeed = false;
      feedLoading.hidden = true;
      feedMore.hidden = !hasMore;
    });
  }

  // Jump to a post, loading older pages until it turns up (at most 10 pages).
  function goToPost(id, tries) {
    tries = tries || 0;
    var target = posts[id];
    if (target) {
      target.scrollIntoView({ block: "center" });
      target.classList.add("flash");
      setTimeout(function () { target.classList.remove("flash"); }, 2500);
      return;
    }
    if (hasMore && tries < 10) {
      loadFeed(false).then(function () { goToPost(id, tries + 1); });
    } else {
      showError("That post is no longer available.");
    }
  }

  /* ---------- notifications ---------- */
  function noteText(n) {
    if (n.type === "cheer") return n.from + " congratulated your post.";
    if (n.type === "comment") return n.from + " commented on your post.";
    return n.from + " also commented on " + n.post_owner + "'s post.";
  }

  function loadNotes() {
    notesLoading.hidden = false;
    notesEmpty.hidden = true;
    return api("GET", "/api/feed/notifications").then(function (r) {
      if (!r.ok) throw new Error("bad");
      notesList.textContent = "";
      r.data.notifications.forEach(function (n) {
        var li = node("li", n.new ? "new" : "");
        var mark = avatar(n.from_avatar, "md");
        if (mark) mark.classList.add("cm-pic");
        else { mark = node("div", "cm-mark", n.from.charAt(0).toUpperCase()); mark.setAttribute("aria-hidden", "true"); }
        var go = node("button", "cm-go", noteText(n));
        go.type = "button";
        go.addEventListener("click", function () {
          showTab("feed");
          goToPost(n.post_id);
        });
        li.appendChild(mark);
        li.appendChild(go);
        li.appendChild(node("time", null, ago(n.age_seconds)));
        notesList.appendChild(li);
      });
      notesEmpty.hidden = r.data.notifications.length > 0;
      // Mark as read only now that the list (with its "new" highlights) is on screen.
      if (r.data.unread > 0) {
        return api("POST", "/api/feed/seen").then(function () { setBadge(0); });
      }
      setBadge(0);
    }).catch(function () {
      showError("Couldn't load notifications. Try again.");
    }).then(function () { notesLoading.hidden = true; });
  }

  /* ---------- tabs ---------- */
  function showTab(which) {
    var feed = which === "feed";
    tabFeed.classList.toggle("current", feed);
    tabNotes.classList.toggle("current", !feed);
    tabFeed.setAttribute("aria-selected", feed ? "true" : "false");
    tabNotes.setAttribute("aria-selected", feed ? "false" : "true");
    panelFeed.hidden = !feed;
    panelNotes.hidden = feed;
    showError("");
    if (!feed) loadNotes();
  }

  tabFeed.addEventListener("click", function () { showTab("feed"); });
  tabNotes.addEventListener("click", function () { showTab("notes"); });
  el("refresh").addEventListener("click", function () {
    if (panelFeed.hidden) loadNotes(); else loadFeed(true);
  });
  feedMore.addEventListener("click", function () { loadFeed(false); });

  /* ---------- start ---------- */
  function applyUnread(d) {
    if (!d || typeof d.unread !== "number" || !panelNotes.hidden) return;
    setBadge(d.unread);
  }

  function syncUnread() {
    fetch("/api/feed/unread", { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(applyUnread)
      .catch(function () {});
  }

  loadFeed(true);
  syncUnread();
  var socket = window.appSocket;
  if (socket) {
    socket.on("unread", applyUnread);
  } else {
    setInterval(syncUnread, 30000);              // fallback only
  }
})();
