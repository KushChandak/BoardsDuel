const urlParams = new URLSearchParams(window.location.search);
const countdown = document.getElementById("#countdown");

const question = document.getElementById("#question")
const a = document.getElementById("#a")
const b = document.getElementById("#b")
const c = document.getElementById("#c")
const d = document.getElementById("#d")
const submit = document.getElementsById("#submit")
var selectedOption = null

const start_at = Math.floor(Number(urlParams.get('start_at')));
const current = Math.floor(Date.now() / 1000);

function selectOption(option) {
    var selectedOption = option
}

function submitOption(option) {
    if (option == null) {
        return;
    }
    else {

    }
}

for (let rem = start_at-current; rem >= 0; rem--) {
    countdown.innerText = start_at-current
}
countdown.style.display = "none";


for (let element of [question, a, b, c, d]) {
    element.style.display = "block"
}

a.addEventListener("click", selectOption("a"))
b.addEventListener("click", selectOption("b"))
c.addEventListener("click", selectOption("c"))
d.addEventListener("click", selectOption("d"))
submit.addEventListener("click", submitOption(selectedOption))

while (true) {
    
}




