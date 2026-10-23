const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
var statusText = document.getElementById("#statusText")

while (true) {
   await sleep(2000);

   async function getStatus() {
   const response = await fetch("/api/lobby/" + CODE);

   if (!response.ok) {                  // 401, 404, 500...
    console.log("failed:", response.status);
    return;
   }

   const data = await response.json();  // JSON text -> JS object
   if (data.status == "Opponent Found") {
    statusText.innerText = "Found Opponent"
    window.location.href = "/duel/" + CODE + "/?start_at=" + data.start_at + "/?q_no=1";
  }
  
}}
