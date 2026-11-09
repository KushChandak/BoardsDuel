// Waiting screen: ask the server every 1.5 s whether an opponent has joined.
// `await sleep()` hands control back to the page, so nothing else is blocked.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const statusText = document.getElementById("statusText");

async function pollLobby() {
  while (true) {
    try {
      const response = await fetch("/api/lobby/" + CODE);
      if (response.status === 404 || response.status === 401) {
        window.location.href = "/home";          // lobby was cancelled or not yours
        return;
      }
      if (response.ok) {
        const data = await response.json();
        if (data.status !== "waiting") {          // opponent joined -> game started
          statusText.textContent = "Opponent found!";
          window.location.replace("/duel/" + CODE);
          return;
        }
      }
    } catch (err) {
      console.log("poll failed, retrying", err);  // network hiccup: just try again
    }
    await sleep(1500);
  }
}

pollLobby();
