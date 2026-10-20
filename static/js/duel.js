const urlParams = new URLSearchParams(window.location.search);
const countdown = document.getElementById("#countdown");

const question = document.getElementById("#question")
const a = document.getElementById("#a")
const b = document.getElementById("#b")
const c = document.getElementById("#c")
const d = document.getElementById("#d")

const start_at = Math.floor(Number(urlParams.get('start_at')));
const current = Math.floor(Date.now() / 1000);

for (let rem = start_at-current; rem >= 0; rem--) {
    countdown.innerText = start_at-current
}
countdown.style.display = "none";


for (let element of [question, a, b, c, d]) {
    element.style.display = "block"
}
