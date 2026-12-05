// Async favorite toggle for artwork cards (stays on the current page without changing backend routes).
document.addEventListener("submit", async (event) => {
  const form = event.target.closest("form[data-favorite-toggle]");
  if (!form) return;
  event.preventDefault();

  const button = form.querySelector("button[aria-pressed]");
  if (!button || button.disabled) return;
  const actionInput = form.querySelector('input[name="action"]');
  const wasPressed = button.getAttribute("aria-pressed") === "true";

  button.disabled = true;
  try {
    const response = await fetch(form.getAttribute("action"), {
      method: "POST",
      body: new FormData(form),
    });
    if (!response.ok) throw new Error();
    const nextPressed = !wasPressed;
    button.setAttribute("aria-pressed", String(nextPressed));
    const nextUrl = nextPressed ? form.dataset.removeUrl : form.dataset.addUrl;
    if (nextUrl) form.setAttribute("action", nextUrl);
    if (actionInput) actionInput.value = nextPressed ? "remove" : "add";
  } catch {
    // Fallback to standard form submit if async request fails
    form.removeAttribute("data-favorite-toggle");
    form.submit();
    return;
  } finally {
    button.disabled = false;
  }
});
