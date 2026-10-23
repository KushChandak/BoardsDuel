const urlParams = new URLSearchParams(window.location.search);
const countdown = document.getElementById("#countdown");
let questions_data;

const question = document.getElementById("#question_img")
const a = document.getElementById("#a")
const b = document.getElementById("#b")
const c = document.getElementById("#c")
const d = document.getElementById("#d")
const submit = document.getElementsById("#submit")
let selectedOption;

const start_at = Math.floor(Number(urlParams.get('start_at')));
const current = Math.floor(Date.now() / 1000);

function selectOption(option) {
    selectedOption = option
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

async function getQuestions() {
  const response = await fetch("/api/questions/" + CODE);
  if (!response.ok) {                  
    console.log("failed:", response.status);
    return;
  }

  questions_data = await response.json();  
}


a.addEventListener("click", selectOption("a"))
b.addEventListener("click", selectOption("b"))
c.addEventListener("click", selectOption("c"))
d.addEventListener("click", selectOption("d"))
submit.addEventListener("click", submitOption(selectedOption))



if (urlParams.get("q_no") == 1) {    
    question.setAttribute("src", questions_data["q1_image"])
}
if (urlParams.get("q_no") == 2) {
    question.setAttribute("src", questions_data["q2_image"])
}
if (urlParams.get("q_no") == 3) {
    question.setAttribute("src", questions_data["q3_image"])
}







