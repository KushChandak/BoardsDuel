/* Profile picture drawer (profile.html, your own profile only).
   Pick a ready-made picture or upload your own. An upload is checked (real image, not just a file name),
   cropped here in the browser to a 256x256 round PNG, and only sent when you press Save. */
(function () {
  "use strict";
  var drawer = document.getElementById("avDrawer");
  var openBtn = document.getElementById("avatarOpen");
  if (!drawer || !openBtn) return;

  var backdrop = document.getElementById("avBackdrop");
  var me = drawer.dataset.user, csrf = drawer.dataset.csrf;
  var OUT = 256;                       // size of the saved picture (must match AVATAR_PX in app.py)
  var S = 340, F = 272;                // stage size and crop circle size on screen
  var MAX_FILE = 10 * 1024 * 1024, MIN_SIDE = 64;

  var $ = function (id) { return document.getElementById(id); };
  var saveBtn = $("avSave"), cancelBtn = $("avCancel"), closeBtn = $("avClose"), errBox = $("avError");
  var drop = $("avDrop"), fileIn = $("avFile"), editor = $("avEditor"), stage = $("avStage"), zoom = $("avZoom"), info = $("avInfo");
  var tiles = Array.prototype.slice.call(drawer.querySelectorAll(".av-tile"));
  var previews = Array.prototype.slice.call(drawer.querySelectorAll("[data-prev] img"));
  var sctx = stage.getContext("2d");
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  stage.width = S * dpr; stage.height = S * dpr;
  var outCanvas = document.createElement("canvas");
  outCanvas.width = OUT; outCanvas.height = OUT;
  var octx = outCanvas.getContext("2d");

  var currentUrl = previews.length ? previews[0].getAttribute("src") : "";
  var currentSlug = drawer.dataset.current || "";      // slug of the saved ready-made picture, "default", or "custom"
  var pending = null;                                  // {type: "preset", slug, url} | {type: "crop"}
  var img = null, imgUrl = null, iw = 0, ih = 0, sc = 1, scMin = 1, ox = 0, oy = 0, raf = 0;
  var lastFocus = null;

  /* ---------- open / close ---------- */
  function open() {
    lastFocus = document.activeElement;
    backdrop.hidden = false;
    requestAnimationFrame(function () { backdrop.classList.add("open"); drawer.classList.add("open"); });
    drawer.setAttribute("aria-hidden", "false");
    document.body.classList.add("av-lock");
    setTimeout(function () { closeBtn.focus(); }, 60);
  }
  function close() {
    backdrop.classList.remove("open"); drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
    document.body.classList.remove("av-lock");
    setTimeout(function () { backdrop.hidden = true; }, 220);
    reset();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function reset() {
    pending = null; hideEditor(); showError("");
    tiles.forEach(function (t) { t.setAttribute("aria-pressed", t.dataset.slug === currentSlug ? "true" : "false"); });
    setPreview(currentUrl);
    saveBtn.disabled = true;
  }
  openBtn.addEventListener("click", open);
  closeBtn.addEventListener("click", close);
  cancelBtn.addEventListener("click", close);
  backdrop.addEventListener("click", close);
  document.addEventListener("keydown", function (e) {
    if (!drawer.classList.contains("open")) return;
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key === "Tab") {                                   // keep the focus inside the drawer
      var f = drawer.querySelectorAll("button:not([disabled]), input:not([disabled]), canvas[tabindex], [href]");
      f = Array.prototype.filter.call(f, function (n) { return n.offsetParent !== null || n === fileIn; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  function showError(msg) { errBox.textContent = msg; errBox.hidden = !msg; }
  function setPreview(url) { previews.forEach(function (p) { p.src = url; }); }

  /* ---------- ready-made pictures ---------- */
  tiles.forEach(function (t) {
    t.addEventListener("click", function () {
      showError(""); hideEditor();
      pending = { type: "preset", slug: t.dataset.slug, url: t.querySelector("img").src };
      tiles.forEach(function (o) { o.setAttribute("aria-pressed", o === t ? "true" : "false"); });
      setPreview(pending.url);
      saveBtn.disabled = false;
    });
  });
  $("avDefault").addEventListener("click", function () {
    showError(""); hideEditor();
    pending = { type: "preset", slug: "default", url: drawer.dataset.defaultUrl };
    tiles.forEach(function (o) { o.setAttribute("aria-pressed", "false"); });
    setPreview(pending.url);
    saveBtn.disabled = false;
  });

  /* ---------- choosing a file: only real images get through ---------- */
  function sniff(buf) {
    var b = new Uint8Array(buf);
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "gif";
    if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
    return null;
  }
  var BAD = "That file is not a picture. Please choose a PNG, JPG, WEBP or GIF image.";
  function takeFile(file) {
    showError("");
    if (!file) return;
    if (file.size > MAX_FILE) { showError("That picture is too big. Please choose one under 10 MB."); return; }
    var head = file.slice ? file.slice(0, 16) : file;
    var reader = new FileReader();
    reader.onerror = function () { showError(BAD); };
    reader.onload = function () {
      if (!sniff(reader.result)) { showError(BAD); return; }       // a .exe or .pdf renamed to .png stops here
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        if (im.naturalWidth < MIN_SIDE || im.naturalHeight < MIN_SIDE) {
          URL.revokeObjectURL(url); showError("That picture is too small. It needs to be at least " + MIN_SIDE + " x " + MIN_SIDE + " pixels."); return;
        }
        if (imgUrl) URL.revokeObjectURL(imgUrl);
        img = im; imgUrl = url; iw = im.naturalWidth; ih = im.naturalHeight;
        startCrop();
      };
      im.onerror = function () { URL.revokeObjectURL(url); showError(BAD); };
      im.src = url;
    };
    reader.readAsArrayBuffer(head);
  }
  fileIn.addEventListener("change", function () { takeFile(fileIn.files[0]); fileIn.value = ""; });
  ["dragenter", "dragover"].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
  ["dragleave", "drop"].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
  drop.addEventListener("drop", function (e) { takeFile(e.dataTransfer && e.dataTransfer.files[0]); });
  $("avAnother").addEventListener("click", function () { fileIn.click(); });

  /* ---------- the crop editor ---------- */
  function hideEditor() { editor.hidden = true; drop.hidden = false; }
  function startCrop() {
    drop.hidden = true; editor.hidden = false;
    scMin = F / Math.min(iw, ih);
    sc = scMin;
    ox = (S - iw * sc) / 2; oy = (S - ih * sc) / 2;     // centred, the shorter side fills the circle
    zoom.value = 0;
    tiles.forEach(function (o) { o.setAttribute("aria-pressed", "false"); });
    pending = { type: "crop" };
    saveBtn.disabled = false;
    schedule();
    stage.focus({ preventScroll: true });
  }
  function clamp() {
    var fx = (S - F) / 2, fy = (S - F) / 2;
    sc = Math.max(scMin, Math.min(scMin * 6, sc));
    ox = Math.min(fx, Math.max(fx + F - iw * sc, ox));
    oy = Math.min(fy, Math.max(fy + F - ih * sc, oy));
  }
  function zoomTo(newSc) {                              // zoom around the middle of the circle
    var cx = (S / 2 - ox) / sc, cy = (S / 2 - oy) / sc;
    sc = newSc; ox = S / 2 - cx * sc; oy = S / 2 - cy * sc;
    clamp(); schedule();
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; paint(); }); }
  function paint() {
    if (!img) return;
    clamp();
    var c = sctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, S, S);
    c.fillStyle = "#0b0e13"; c.fillRect(0, 0, S, S);
    c.imageSmoothingQuality = "high";
    c.drawImage(img, ox, oy, iw * sc, ih * sc);
    c.fillStyle = "rgba(6, 8, 12, 0.7)";                // everything outside the circle is cut away
    c.beginPath(); c.rect(0, 0, S, S); c.arc(S / 2, S / 2, F / 2, 0, Math.PI * 2, true); c.fill("evenodd");
    c.strokeStyle = "rgba(255, 255, 255, 0.92)"; c.lineWidth = 2;
    c.beginPath(); c.arc(S / 2, S / 2, F / 2, 0, Math.PI * 2); c.stroke();

    var fx = (S - F) / 2, sw = F / sc;                  // the kept square, in picture pixels
    octx.clearRect(0, 0, OUT, OUT);
    octx.save(); octx.imageSmoothingQuality = "high";
    octx.beginPath(); octx.arc(OUT / 2, OUT / 2, OUT / 2, 0, Math.PI * 2); octx.clip();
    octx.drawImage(img, (fx - ox) / sc, (fx - oy) / sc, sw, sw, 0, 0, OUT, OUT);
    octx.restore();
    if (pending && pending.type === "crop") setPreview(outCanvas.toDataURL("image/png"));

    var cut = Math.max(0, Math.round((1 - (Math.PI * sw * sw / 4) / (iw * ih)) * 100));
    info.innerHTML = "Original <b>" + iw + " \u00d7 " + ih + "</b> px. Kept <b>" + Math.round(sw) + " \u00d7 " + Math.round(sw) +
      "</b> px, so <b>" + cut + "%</b> of the picture is cut off (the dark part)." +
      (sw < OUT / 2 ? ' <span class="warn">This area is small, so it may look blurry.</span>' : "");
  }
  zoom.addEventListener("input", function () { zoomTo(scMin * (1 + 5 * zoom.value / 100)); });
  function syncSlider() { zoom.value = Math.round(((sc / scMin) - 1) / 5 * 100); }

  var drag = null;
  stage.addEventListener("pointerdown", function (e) {
    drag = { x: e.clientX, y: e.clientY, ox: ox, oy: oy };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var k = S / stage.getBoundingClientRect().width;
    ox = drag.ox + (e.clientX - drag.x) * k; oy = drag.oy + (e.clientY - drag.y) * k;
    schedule();
  });
  ["pointerup", "pointercancel"].forEach(function (n) { stage.addEventListener(n, function () { drag = null; }); });
  stage.addEventListener("wheel", function (e) {
    e.preventDefault(); zoomTo(sc * Math.exp(-e.deltaY * 0.0015)); syncSlider();
  }, { passive: false });
  stage.addEventListener("keydown", function (e) {
    var step = 12, used = true;
    if (e.key === "ArrowLeft") ox += step; else if (e.key === "ArrowRight") ox -= step;
    else if (e.key === "ArrowUp") oy += step; else if (e.key === "ArrowDown") oy -= step;
    else if (e.key === "+" || e.key === "=") { zoomTo(sc * 1.08); syncSlider(); }
    else if (e.key === "-") { zoomTo(sc / 1.08); syncSlider(); }
    else used = false;
    if (used) { e.preventDefault(); schedule(); }
  });

  /* ---------- save ---------- */
  function done(json) {
    var url = json.url;
    document.querySelectorAll('.av[data-user="' + (window.CSS && CSS.escape ? CSS.escape(me) : me) + '"] img').forEach(function (i) { i.src = url; });
    currentUrl = url;
    currentSlug = json.kind === "preset" ? json.value : json.kind;      // "default" or "custom" or a slug
    tiles.forEach(function (t) { t.setAttribute("aria-pressed", t.dataset.slug === currentSlug ? "true" : "false"); });
    close();
  }
  function post(url, body) {
    saveBtn.disabled = true; saveBtn.textContent = "Saving...";
    fetch(url, { method: "POST", body: body, credentials: "same-origin", headers: { "X-CSRF-Token": csrf, "Accept": "application/json" } })
      .then(function (r) { return r.json().catch(function () { return { error: "Something went wrong. Please try again." }; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        saveBtn.textContent = "Save";
        if (res.ok && res.j.ok) { done(res.j); } else { showError(res.j.error || "Could not save."); saveBtn.disabled = false; }
      })
      .catch(function () { saveBtn.textContent = "Save"; saveBtn.disabled = false; showError("No connection. Please try again."); });
  }
  saveBtn.addEventListener("click", function () {
    if (!pending) return;
    showError("");
    var fd = new FormData();
    if (pending.type === "preset") { fd.append("preset", pending.slug); post(drawer.dataset.presetUrl, fd); return; }
    paint();
    outCanvas.toBlob(function (blob) {
      if (!blob) { showError("Could not prepare that picture."); return; }
      fd.append("image", blob, "avatar.png");
      post(drawer.dataset.uploadUrl, fd);
    }, "image/png");
  });

  reset();
})();
