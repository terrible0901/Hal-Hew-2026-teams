document.querySelectorAll(".password-toggle").forEach((button) => {
    const input = document.getElementById(button.getAttribute("aria-controls"));
    button.addEventListener("click", () => {
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        button.setAttribute("aria-pressed", String(show));
        button.setAttribute("aria-label", show ? "パスワードを隠す" : "パスワードを表示");
    });
});

const signupPassword = document.getElementById("password");
const signupConfirmation = document.getElementById("confirmation");
if (signupPassword && signupConfirmation) {
    const syncConfirmationValidity = () => {
        const mismatch = Boolean(signupConfirmation.value) && signupPassword.value !== signupConfirmation.value;
        signupConfirmation.setCustomValidity(mismatch ? "確認用のパスワードが一致しません。" : "");
    };
    signupPassword.addEventListener("input", syncConfirmationValidity);
    signupConfirmation.addEventListener("input", syncConfirmationValidity);
}
