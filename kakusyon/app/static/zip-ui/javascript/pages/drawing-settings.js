
import { markCatTransitionPending } from "../features/cat-transition.js";
import {

  drawingThemes,

  drawingTimes,

  getDrawingTheme,

  randomDrawingTheme,

} from "../features/drawing-settings-data.js";




let seconds = 60;



let theme = "food";



let mode = null;
let rouletteTimerId = null;
let isSpinningRoulette = false;



const modeDialog = document.querySelector("#setup-mode-dialog");



const modeInputs = document.querySelectorAll('input[name="drawing-mode"]');



const startButton = document.querySelector("#setup-start");



const background = document.querySelector("#setup-background");



const randomResult = document.querySelector("#setup-random-result");
const randomButton = document.querySelector("#setup-random");



const timeContainer = document.querySelector("#setup-times");



const themeContainer = document.querySelector("#setup-themes");







function appendOption(templateId, container, label, value, choose) {

  const template = document.querySelector(templateId);



  const fragment = template.content.cloneNode(true);



  const button = fragment.querySelector("button");



  button.textContent = label;



  button.dataset.value = String(value);



  button.addEventListener("click", choose);



  container.append(fragment);

}




function renderSelection() {

  for (const button of timeContainer.querySelectorAll("button")) {

    button.setAttribute(

      "aria-pressed",



      String(Number(button.dataset.value) === seconds),

    );

  }



  for (const button of themeContainer.querySelectorAll("button")) {

    button.setAttribute(

      "aria-pressed",



      String(button.dataset.value === theme),

    );

  }



  background.src = getDrawingTheme(theme).image;



  for (const input of modeInputs) {
    input.checked = input.value === mode;
  }



  startButton.disabled = mode === null || isSpinningRoulette;

}

function clearRouletteClasses() {
  for (const button of themeContainer.querySelectorAll("button")) {
    button.classList.remove("is-roulette-lit", "is-roulette-winner");
  }
}

function cancelRoulette() {
  if (rouletteTimerId !== null) {
    window.clearTimeout(rouletteTimerId);
    rouletteTimerId = null;
  }
  isSpinningRoulette = false;
  randomButton?.classList.remove("is-spinning");
  randomButton?.removeAttribute("aria-busy");
  clearRouletteClasses();
}




for (const item of drawingTimes) {

  appendOption(

    "#setup-time-template",



    timeContainer,



    item.label,



    item.seconds,



    () => {

      seconds = item.seconds;



      renderSelection();

    },

  );

}



for (const item of drawingThemes) {

  appendOption(

    "#setup-theme-template",



    themeContainer,



    item.label,



    item.id,



    () => {
      cancelRoulette();
      theme = item.id;

      randomResult.textContent = "";
      randomResult.classList.remove("is-winner");
      randomResult.hidden = true;

      renderSelection();
    },

  );

}




modeDialog.addEventListener("cancel", (event) => event.preventDefault());



for (const button of modeDialog.querySelectorAll("[data-mode]")) {

  button.addEventListener("click", () => {

    mode = button.dataset.mode;



    modeDialog.close();



    renderSelection();

  });

}



for (const input of modeInputs) {
  input.addEventListener("change", () => {
    mode = input.value;
    renderSelection();
  });
}



randomButton.addEventListener("click", () => {
  cancelRoulette();
  const selected = randomDrawingTheme();
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const themeButtons = Array.from(themeContainer.querySelectorAll("button"));
  const finishSpin = () => {
    rouletteTimerId = null;
    isSpinningRoulette = false;
    randomButton.classList.remove("is-spinning");
    randomButton.removeAttribute("aria-busy");
    clearRouletteClasses();

    theme = selected.id;
    renderSelection();

    const winnerButton = themeButtons.find((btn) => btn.dataset.value === selected.id);
    if (winnerButton && !reducedMotion) {
      void winnerButton.offsetWidth;
      winnerButton.classList.add("is-roulette-winner");
    }

    randomResult.hidden = false;
    randomResult.classList.remove("is-winner");
    void randomResult.offsetWidth;
    randomResult.textContent = `選ばれたお題：${selected.label}`;
    randomResult.classList.add("is-winner");
  };

  if (reducedMotion || themeButtons.length <= 1) {
    finishSpin();
    return;
  }

  const currentIdx = Math.max(0, drawingThemes.findIndex((item) => item.id === theme));
  const targetIdx = Math.max(0, drawingThemes.findIndex((item) => item.id === selected.id));
  const totalThemes = drawingThemes.length;
  const extraCycles = 2;
  const stepOffset = (targetIdx - currentIdx + totalThemes) % totalThemes;
  const totalSteps = extraCycles * totalThemes + (stepOffset === 0 ? totalThemes : stepOffset);

  isSpinningRoulette = true;
  renderSelection();
  randomButton.classList.add("is-spinning");
  randomButton.setAttribute("aria-busy", "true");
  randomResult.hidden = false;
  randomResult.classList.remove("is-winner");

  let step = 0;
  const tick = () => {
    step += 1;
    const idx = (currentIdx + step) % totalThemes;
    const activeTheme = drawingThemes[idx];

    clearRouletteClasses();
    const activeButton = themeButtons[idx];
    if (activeButton) {
      activeButton.classList.add("is-roulette-lit");
    }
    randomResult.textContent = `抽選中… ${activeTheme.label}`;

    if (step >= totalSteps) {
      rouletteTimerId = window.setTimeout(finishSpin, 180);
      return;
    }

    const progress = step / totalSteps;
    const delay = Math.round(48 + Math.pow(progress, 2.35) * 230);
    rouletteTimerId = window.setTimeout(tick, delay);
  };

  tick();
});




let startingDraw = false;
startButton.addEventListener("click", () => {

  if (startingDraw || (mode !== "normal" && mode !== "pro")) {

    return;

  }
  startingDraw = true;
  startButton.disabled = true;

  const query = new URLSearchParams({

    time: {30: "short", 60: "mid", 3600: "long"}[seconds] ?? "mid",

    theme: {character: "chara", doumae: "domae"}[theme] ?? theme,

    mode: mode === "normal" ? "simple" : mode,

  });

  markCatTransitionPending();
  window.location.href = `/draw/canvas?${query}`;

});

window.addEventListener("pageshow", () => {
  startingDraw = false;
  renderSelection();
});



renderSelection();
modeDialog.showModal();
