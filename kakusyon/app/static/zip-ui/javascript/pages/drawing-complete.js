
import {


  getDrawingTheme,


} from "../features/drawing-settings-data.js";



import {



  storageKeys,

} from "../features/local-storage.js";







import { createDrawingSaveDialog } from "../common/image-save-dialog.js";




let image = "";



let theme = "food";









const errorMessage = document.querySelector("#complete-error");



const saveButton = document.querySelector("#complete-save");















const descriptionInput = document.querySelector("#complete-description");



const descriptionCount = document.querySelector(

  "#complete-description-count",

);




function setError(message) {

  errorMessage.textContent = message;



  errorMessage.hidden = !message;

}



try {

  image = sessionStorage.getItem(storageKeys.lastDrawing) ?? "";



  theme = sessionStorage.getItem(storageKeys.lastTheme) ?? "food";





} catch {

  setError(

    "作品データを読み込めませんでした。保存設定を確認してください。",

  );

}



const selectedTheme = getDrawingTheme(theme);



document.querySelector("#complete-theme").textContent =

  "お題：" + selectedTheme.label;



document.querySelector("#complete-image-frame").hidden = !image;



document.querySelector("#complete-empty").hidden = Boolean(image);



const framingStage = document.querySelector("#complete-framing-stage");
const framingCaption = document.querySelector("#complete-framing-caption");
const framingReplay = document.querySelector("#complete-framing-replay");

function playFramingReveal() {
  if (!framingStage || !image) return;
  framingStage.classList.add("is-framed");
  framingStage.classList.remove("is-framing-play");
  void framingStage.offsetWidth;
  framingStage.classList.add("is-framing-play");
}

if (image) {
  const completeImage = document.querySelector("#complete-image");
  completeImage.src = image;
  if (framingCaption) framingCaption.hidden = false;
  requestAnimationFrame(playFramingReveal);
}

if (framingReplay) {
  framingReplay.addEventListener("click", playFramingReveal);
}



saveButton.disabled = !image;




createDrawingSaveDialog({

  dialog: document.querySelector("#complete-save-dialog"),



  trigger: saveButton,



  getImage: () => image,



  returnTo: "/draw/complete",

});




function updateDescriptionCount() {

  // Python strips Unicode whitespace and counts code points, including emoji joiners.
  const text = descriptionInput.value.replace(/^[\p{White_Space}\u001c-\u001f]+|[\p{White_Space}\u001c-\u001f]+$/gu, "");
  const count = Array.from(text).length;
  const invalid = count > 100;
  descriptionCount.textContent = count + " / 100字";
  descriptionCount.classList.toggle("is-invalid", invalid);
  descriptionInput.setAttribute("aria-invalid", String(invalid));
  descriptionInput.setCustomValidity(invalid ? "作品説明は100字以内で入力してください。" : "");
}



descriptionInput.addEventListener("input", updateDescriptionCount);



updateDescriptionCount();




// document.querySelector("#complete-publish").addEventListener("submit", (event) => event.preventDefault());
