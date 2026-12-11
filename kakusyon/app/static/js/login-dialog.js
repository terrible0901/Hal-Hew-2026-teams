const guestDialog = document.querySelector(".guest-login");
const loginForm = guestDialog.querySelector(".auth-form");
const errorMessage = guestDialog.querySelector(".login-error");
const dismissalKey = "artoak.guestLoginDismissed";
let resumeUrl = guestDialog.dataset.resume || "";
let submitting = false;

function wasDismissed() {
    try { return sessionStorage.getItem(dismissalKey) === "1"; }
    catch { return false; }
}

function setDismissed(value) {
    try {
        if (value) sessionStorage.setItem(dismissalKey, "1");
        else sessionStorage.removeItem(dismissalKey);
    } catch { /* 閲覧はストレージが無効な場合も続けられる。 */ }
}

function promptLogin(destination = "") {
    resumeUrl = destination;
    guestDialog.showModal();
}

guestDialog.querySelector('form[method="dialog"]').addEventListener("submit", () => setDismissed(true));
guestDialog.addEventListener("cancel", () => setDismissed(true));
guestDialog.addEventListener("close", () => {
    resumeUrl = "";
    loginForm.reset();
    const passwordToggle = loginForm.querySelector(".password-toggle");
    if (passwordToggle.getAttribute("aria-pressed") === "true") passwordToggle.click();
    errorMessage.hidden = true;
});

document.addEventListener("click", event => {
    const link = event.target.closest("a[href]");
    if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (link.hasAttribute("data-member-link") || link.pathname === guestDialog.dataset.loginPage) {
        event.preventDefault();
        promptLogin(link.hasAttribute("data-member-link") ? link.href : "");
    }
});

document.addEventListener("submit", event => {
    if (event.target.getAttribute("action") === guestDialog.dataset.loginPage) {
        event.preventDefault();
        promptLogin();
    }
});

loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (submitting) return;
    submitting = true;
    const submit = loginForm.querySelector('[type="submit"]');
    const destination = resumeUrl || location.href;
    submit.disabled = true;
    errorMessage.hidden = true;
    try {
        const response = await fetch(loginForm.action, {method: "POST", body: new FormData(loginForm)});
        if (!response.ok) throw new Error();
        const result = new DOMParser().parseFromString(await response.text(), "text/html");
        if (result.body.dataset.authenticated === "true") {
            const notice = result.querySelector(".notice:not(.error)")?.textContent?.trim();
            if (notice) {
                try {
                    sessionStorage.setItem("artoak.pendingToast", JSON.stringify({ category: "success", message: notice }));
                } catch { /* ignore storage errors */ }
            }
            setDismissed(false);
            location.assign(destination);
            return;
        }
        errorMessage.textContent = result.querySelector(".notice.error")?.textContent || "ログインできませんでした。";
    } catch {
        errorMessage.textContent = "通信に失敗しました。もう一度お試しください。";
    } finally {
        submitting = false;
        submit.disabled = false;
    }
    errorMessage.hidden = false;
});

if (guestDialog.hasAttribute("data-required")) {
    const url = new URL(location.href);
    for (const key of ["login", "account", "draw"]) url.searchParams.delete(key);
    history.replaceState(history.state, "", url);
    promptLogin(resumeUrl);
} else if (!wasDismissed()) {
    promptLogin();
}
