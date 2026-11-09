// The server runs the game and decides everything; this page only shows the
// state it gets every second and sends the player's answer.
// Flow for a question: pick A/B/C/D (you can change your mind), then press Submit.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const $ = (id) => document.getElementById(id);
const buttons = Array.from(document.querySelectorAll(".opt"));
const submitBtn = $("submit");

let state = null;        // latest state from the server
let deadline = 0;        // browser time (ms) when the running countdown ends
let selected = null;     // the option I have highlighted but not submitted yet
let submitted = null;    // {q, choice}: my submitted answer, kept until the server confirms
let feedbackMsg = "";    // result of my last answer ("You got the point!", ...)
let shownImage = "";
let lastQ = 0;
let confettiQ = 0;      // last question I threw confetti for
let polling = false;
let sending = false;

// ---- sounds: made in the browser with Web Audio, so no sound files are needed
let soundOn = true;
try { soundOn = localStorage.getItem("duelSound") !== "off"; } catch (err) {}
let audioCtx = null;

function getAudio() {                              // browsers only allow sound after a click
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch (err) { audioCtx = null; }
  return audioCtx;
}

function beep(ctx, freq, start, length, type, volume) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t = ctx.currentTime + start;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

function playSound(kind) {
  if (!soundOn) return;
  const ctx = getAudio();
  if (!ctx) return;
  if (kind === "correct") {                        // two rising notes
    beep(ctx, 660, 0, 0.18, "sine", 0.25);
    beep(ctx, 880, 0.15, 0.3, "sine", 0.25);
  } else if (kind === "wrong") {                   // low falling buzz
    beep(ctx, 220, 0, 0.25, "sawtooth", 0.12);
    beep(ctx, 160, 0.2, 0.35, "sawtooth", 0.12);
  }
}

const soundBtn = $("soundBtn");
function showSoundBtn() { soundBtn.textContent = "Sound: " + (soundOn ? "On" : "Off"); }
soundBtn.addEventListener("click", () => {
  soundOn = !soundOn;
  try { localStorage.setItem("duelSound", soundOn ? "On" : "Off"); } catch (err) {}
  showSoundBtn();
  if (soundOn) playSound("correct");               // short preview, also unlocks audio
});
showSoundBtn();

function render(s) {
  state = s;
  if (s.phase === "finished") { window.location.replace("/result/" + CODE); return; }
  if (s.phase === "waiting")  { window.location.replace("/lobby/" + CODE);  return; }

  $("oppName").textContent = s.opponent;
  $("myScore").textContent = s.my_score;
  $("oppScore").textContent = s.opp_score;
  $("qLabel").textContent = "Question " + s.question_no + " of " + s.total;

  if (s.phase === "countdown") {
    $("countdownBox").hidden = false;
    $("questionBox").hidden = true;
    $("timer").textContent = "";
    deadline = Date.now() + s.seconds_to_start * 1000;
    return;
  }

  $("countdownBox").hidden = true;
  $("questionBox").hidden = false;

  if (s.question_no !== lastQ) {                  // a new question started
    lastQ = s.question_no;
    selected = null;
    submitted = null;
    feedbackMsg = "";
  }
  if (s.image !== shownImage) {
    shownImage = s.image;
    $("question_img").src = s.image;
  }
  if (s.phase === "reveal") {
    deadline = Date.now() + s.seconds_to_next * 1000;
  }

  // what I have already submitted for this question (server is the truth)
  const mine = s.my_choice || (submitted && submitted.q === s.question_no ? submitted.choice : null);
  const canPick = s.phase === "question" && mine === null;

  buttons.forEach((b) => {
    const c = b.dataset.choice;
    b.disabled = !canPick;
    b.classList.toggle("picked", (mine === null ? selected === c : mine === c) && s.phase === "question");
    b.classList.toggle("correct", s.phase === "reveal" && s.correct_option === c);
    b.classList.toggle("wrong", s.phase === "reveal" && mine === c && s.correct_option !== c);
  });
  submitBtn.disabled = !canPick || selected === null || sending;
  submitBtn.hidden = s.phase === "reveal";

  if (s.phase === "reveal" && s.q_winner === "me" && confettiQ !== s.question_no) {
    confettiQ = s.question_no;                     // once per question
    if (window.confetti) window.confetti();
  }

  let msg = feedbackMsg;
  if (s.phase === "reveal") {
    msg = s.q_winner === "me" ? "You got the point!"
        : s.q_winner === "opponent" ? "Your opponent got the point."
        : "Nobody got this one.";
  } else if (!msg && mine) {
    msg = "Answer submitted. Waiting for your opponent...";
  }
  $("feedback").textContent = msg;
}

function renderTimer() {                           // runs 5 times a second
  if (!state) return;
  const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  if (state.phase === "countdown") {
    const big = $("countdown");
    big.textContent = left > 0 ? left : "Go!";
    big.classList.toggle("go", left <= 0);
  } else if (state.phase === "question") {
    $("timer").textContent = "";                   // no time limit on a question
  } else if (state.phase === "reveal") {
    $("timer").textContent = state.question_no < state.total
      ? "Next question in " + left + "s" : "Result in " + left + "s";
  }
}

async function poll() {
  if (polling) return;
  polling = true;
  try {
    const response = await fetch("/api/duel/" + CODE + "/state");
    if (response.status === 401) { window.location.href = "/login"; return; }
    if (response.status === 404) { window.location.href = "/home";  return; }
    if (response.ok) { render(await response.json()); $("conn").hidden = true; }
    else { $("conn").hidden = false; }
  } catch (err) {
    $("conn").hidden = false;                      // network problem: the loop retries
  } finally {
    polling = false;
  }
}

function selectOption(choice) {
  if (!state || state.phase !== "question" || sending) return;
  if (state.my_choice || (submitted && submitted.q === state.question_no)) return;
  selected = choice;
  render(state);                                   // update the highlight and the Submit button
}

async function submitAnswer() {
  if (!state || state.phase !== "question" || sending || selected === null) return;
  if (state.my_choice || (submitted && submitted.q === state.question_no)) return;
  sending = true;
  getAudio();                                      // unlock sound while we are inside the click
  const q = state.question_no;
  const choice = selected;
  submitted = { q: q, choice: choice };
  render(state);                                   // lock everything right away
  try {
    const response = await fetch("/api/duel/" + CODE + "/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q_no: q, choice: choice }),
    });
    const data = await response.json();
    feedbackMsg = {
      won:     "Correct! You got the point!",
      late:    "Correct, but your opponent was faster.",
      wrong:   "Wrong answer. Your opponent gets the point.",
      closed:  "Too late, this question is already over.",
      already: "You already answered this question.",
    }[data.result] || "";
    if (data.result === "won" || data.result === "late") playSound("correct");
    else if (data.result === "wrong") playSound("wrong");
  } catch (err) {
    submitted = null;                              // didn't go through: let them try again
    feedbackMsg = "Couldn't send your answer. Try again.";
  } finally {
    sending = false;
  }
  await poll();                                    // refresh the screen straight away
}

buttons.forEach((b) => b.addEventListener("click", () => selectOption(b.dataset.choice)));
submitBtn.addEventListener("click", submitAnswer);

async function loop() {
  while (true) {
    await poll();
    await sleep(1000);
  }
}

setInterval(renderTimer, 200);
loop();