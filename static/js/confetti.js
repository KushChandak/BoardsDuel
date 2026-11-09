// Confetti burst, no library needed. Usage: confetti()  or  confetti({ count: 200, duration: 3500 })
(function () {
  var COLORS = ["#ffb547", "#5cd6e0", "#4ade80", "#ff6b6b", "#f2f4f7"];   // the site's colours

  window.confetti = function (opts) {
    opts = opts || {};
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    var count = opts.count || 160;
    var duration = opts.duration || 2500;
    var canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999";
    document.body.appendChild(canvas);
    var ctx = canvas.getContext("2d");
    var dpr = window.devicePixelRatio || 1;
    var w = canvas.width = window.innerWidth * dpr;
    var h = canvas.height = window.innerHeight * dpr;

    // half fire from the left edge, half from the right edge, aimed up and inward
    var pieces = [];
    for (var i = 0; i < count; i++) {
      var fromLeft = i % 2 === 0;
      var speed = (9 + Math.random() * 11) * dpr;
      pieces.push({
        x: fromLeft ? 0 : w,
        y: h * (0.55 + Math.random() * 0.2),
        vx: (fromLeft ? 1 : -1) * speed,
        vy: (-Math.random() * 14 - 8) * dpr,
        size: (6 + Math.random() * 6) * dpr,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.4,
        color: COLORS[i % COLORS.length]
      });
    }

    var start = performance.now();
    function frame(now) {
      var t = now - start;
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = Math.max(0, Math.min(1, (duration - t) / 600));   // fade out at the end
      pieces.forEach(function (p) {
        p.vy += 0.35 * dpr;                      // gravity
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      });
      if (t < duration) requestAnimationFrame(frame);
      else canvas.remove();
    }
    requestAnimationFrame(frame);
  };
})();