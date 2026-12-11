// Top flash toast interactions: close button, auto-dismiss, and pending post-login toast display.
function wireFlashToast(toast) {
  const isError = toast.dataset.flashCategory === "error";
  const isInline = Boolean(toast.closest(".auth-card"));
  const closeButton = toast.querySelector("[data-flash-close]");
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let timerId = null;
  let dismissed = false;

  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    const stack = toast.parentElement;
    const cleanup = () => {
      toast.remove();
      if (stack && stack.classList.contains("flash-toast-stack") && !stack.children.length) {
        stack.remove();
      }
    };
    if (reducedMotion) {
      cleanup();
      return;
    }
    toast.classList.add("is-leaving");
    window.setTimeout(cleanup, 240);
  };

  closeButton?.addEventListener("click", dismiss);

  if (!isError && !isInline) {
    const startTimer = () => {
      if (dismissed) return;
      timerId = window.setTimeout(dismiss, 4500);
    };
    const pauseTimer = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
    };
    toast.addEventListener("mouseenter", pauseTimer);
    toast.addEventListener("mouseleave", startTimer);
    toast.addEventListener("focusin", pauseTimer);
    toast.addEventListener("focusout", startTimer);
    startTimer();
  }
}

function showTopToast(message, category = "success") {
  const main = document.querySelector(".site-main");
  if (!main || !message) return;
  let stack = main.querySelector(":scope > .flash-toast-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.className = "flash-toast-stack";
    stack.setAttribute("aria-live", "polite");
    main.prepend(stack);
  }
  const toast = document.createElement("div");
  toast.className = `flash-toast flash-toast-${category}`;
  toast.dataset.flashToast = "";
  toast.dataset.flashCategory = category;

  const icon = document.createElement("span");
  icon.className = "flash-toast-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = category === "error" ? "!" : category === "success" ? "✓" : "i";

  const text = document.createElement("p");
  text.className = `notice ${category}`;
  text.setAttribute("role", category === "error" ? "alert" : "status");
  text.textContent = message;

  const close = document.createElement("button");
  close.type = "button";
  close.className = "flash-toast-close";
  close.dataset.flashClose = "";
  close.setAttribute("aria-label", "通知を閉じる");
  close.textContent = "×";

  toast.append(icon, text, close);
  stack.append(toast);
  wireFlashToast(toast);
}

document.querySelectorAll("[data-flash-toast]").forEach(wireFlashToast);

try {
  const raw = sessionStorage.getItem("artoak.pendingToast");
  if (raw) {
    sessionStorage.removeItem("artoak.pendingToast");
    const pending = JSON.parse(raw);
    if (pending && typeof pending.message === "string" && pending.message) {
      showTopToast(pending.message, pending.category || "success");
    }
  }
} catch {
  // Ignore sessionStorage read/parse issues.
}
