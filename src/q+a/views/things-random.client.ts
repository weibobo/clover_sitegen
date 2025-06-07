const div = document.querySelector("div")!;
function another() {
  div.innerText = String(Math.floor(Math.random() * 999999) + 1);
}
document.querySelector("button")!.addEventListener("click", another);
