/* KaTeX rendering for question text and options.
 *
 * Load order (all defer, so document order matters):
 *   vendor/katex/katex.min.js
 *   vendor/katex/auto-render.min.js
 *   js/math-render.js
 *
 * After setting an element's text, call renderMath(el). The helpers below are also
 * exposed globally so the page scripts can use them without importing anything. */
(function () {
  "use strict";

  var OPTS = {
    delimiters: [
      { left: "$$", right: "$$", display: true },
      { left: "$", right: "$", display: false }
    ],
    throwOnError: false,
    strict: false,
    ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code"]
  };

  // Render the $...$ / $$...$$ in one element. A malformed formula is left as raw
  // text instead of throwing, so a bad question can never blank the screen.
  function renderMath(el) {
    if (!el || typeof window.renderMathInElement !== "function") return;
    try {
      window.renderMathInElement(el, OPTS);
    } catch (e) {
      /* leave the raw text */
    }
  }

  // Set an element's text and render its maths in one go.
  function setMathText(el, text) {
    if (!el) return;
    el.textContent = text == null ? "" : String(text);
    renderMath(el);
  }

  // Fill a question card (.board) with the question's text and render its maths.
  // The card is emptied first: it holds nothing but the question.
  function renderQuestionCard(el, question) {
    if (!el || !question) return;
    el.textContent = "";
    var p = document.createElement("p");
    p.className = "qtext";
    p.textContent = question.text == null ? "" : String(question.text);
    el.appendChild(p);
    renderMath(p);
  }

  // Put each option's text inside its button. Buttons carry data-choice="a".."d";
  // the text goes in the .opt-text span when there is one (the key badge stays put).
  function setOptionTexts(buttons, options) {
    var byKey = {};
    (options || []).forEach(function (o) { byKey[o.key] = o.text; });
    (buttons || []).forEach(function (b) {
      var target = b.querySelector(".opt-text") || b;
      setMathText(target, byKey[b.dataset.choice] == null ? "" : byKey[b.dataset.choice]);
    });
  }

  window.renderMath = renderMath;
  window.setMathText = setMathText;
  window.renderQuestionCard = renderQuestionCard;
  window.setOptionTexts = setOptionTexts;
})();
