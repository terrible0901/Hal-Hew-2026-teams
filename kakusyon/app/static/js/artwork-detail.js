import {formatRemainingTime, startCountdowns} from "./auction-countdown.js";

const artworkImage = document.getElementById("artwork-image");
function showImageSize() {
    if (!artworkImage.naturalWidth) return;
    const size = document.getElementById("artwork-size");
    const original = Number(artworkImage.dataset.originalSize);
    size.querySelector("dd").textContent = `${original || artworkImage.naturalWidth} × ${original || artworkImage.naturalHeight} px`;
    size.hidden = false;
}
artworkImage.addEventListener("load", showImageSize);
showImageSize();

async function loadRelatedArtworks() {
    const grid = document.getElementById("related-artworks");
    const status = document.getElementById("related-status");
    try {
        const response = await fetch(grid.dataset.src);
        const receivedAt = Date.now();
        if (!response.ok) throw new Error();
        const page = new DOMParser().parseFromString(await response.text(), "text/html");
        const cards = page.querySelectorAll(".artwork-card-shell");
        grid.replaceChildren(...cards);
        startCountdowns(grid, receivedAt, loadRelatedArtworks);
        status.textContent = cards.length ? "" : "ほかに表示できる作品はありません。";
    } catch {
        grid.replaceChildren();
        status.textContent = "ほかの作品を読み込めませんでした。";
    }
}
loadRelatedArtworks();

const dialog = document.getElementById("auction-confirm");
const confirmButton = document.getElementById("confirm-action");
const backButton = document.getElementById("keep-editing");
const artworkTitle = document.querySelector("[data-art-title]").textContent;
let pendingForm = null;

document.querySelectorAll("form[data-confirm]").forEach(form => {
    // #error 確定処理は担当者が実装中。確認と入力検証のみ有効にする。
    form.addEventListener("submit", event => {
        event.preventDefault();
        pendingForm = form;
        const fields = form.elements;
        const action = form.dataset.action;
        let detail = "「" + artworkTitle + "」の出品を取り消します。";
        if (action === "bid") {
            detail = "「" + artworkTitle + "」に" + Number(fields.bid_amount.value).toLocaleString("ja-JP") + "ptで入札します。";
        } else if (action === "relist") {
            detail = "「" + artworkTitle + "」を開始価格" + Number(fields.price.value).toLocaleString("ja-JP") + "pt、開催時間" + fields.minutes.value + "分で再出品します。";
        }
        dialog.querySelector("h2").textContent = form.dataset.confirm;
        dialog.querySelector("p").textContent = detail;
        confirmButton.textContent = {bid:"入札する", cancel:"取り消す", relist:"再出品する"}[action];
        backButton.textContent = action === "cancel" ? "出品を続ける" : "戻る";
        dialog.showModal();
    });
});

backButton.addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => { pendingForm = null; });
window.addEventListener("pageshow", event => {
    if (event.persisted && dialog.open) dialog.close();
});

const deadline = document.querySelector("[data-state-url]");
const quickStepButtons = Array.from(document.querySelectorAll("[data-bid-step]"));

quickStepButtons.forEach((button) => {
    button.addEventListener("click", () => {
        const form = button.closest("[data-bid-form]");
        const amount = form?.elements?.bid_amount;
        if (!amount || amount.disabled) return;
        const step = Number(button.dataset.bidStep) || 0;
        const min = Number(amount.min) || 1;
        const max = Number(amount.max) || 2147483647;
        const base = Number(amount.value) || (min - 1);
        const next = Math.min(max, Math.max(min, base + step));
        amount.value = String(next);
        amount.dispatchEvent(new Event("input", { bubbles: true }));
    });
});

async function refreshAuction() {
    try {
        if (document.hidden) return;
        const response = await fetch(deadline.dataset.stateUrl, {cache:"no-store"});
        if (!response.ok) return;
        const state = await response.json();
        if (state.status !== deadline.dataset.initialState) { location.reload(); return; }
        document.querySelector("[data-auction-time]").textContent =
            state.remaining <= 0 ? "終了・結果確定待ち" : formatRemainingTime(state.remaining);
        document.querySelector("[data-auction-price]").textContent =
            Number(state.current_price).toLocaleString("ja-JP") + "pt";
        const form = document.querySelector("[data-bid-form]");
        const autoLimit = document.querySelector('input[name="maximum"]');
        if (autoLimit) {
            autoLimit.min = state.current_price + 1;
            autoLimit.disabled = state.remaining <= 0 || state.current_price >= Number(autoLimit.max);
        }
        if (form) {
            const amount = form.elements.bid_amount;
            const changed = Number(form.elements.seen_price.value) !== state.current_price;
            if (changed || state.remaining <= 0) {
                if (dialog.open && pendingForm === form) dialog.close();
                form.elements.seen_price.value = state.current_price;
                amount.min = state.current_price + 1;
                amount.disabled = state.remaining <= 0 || state.current_price >= Number(amount.max);
                amount.value = amount.disabled ? "" : Math.max(state.current_price + 1, Number(amount.value));
                form.querySelector('button[type="submit"]').disabled = amount.disabled;
                quickStepButtons.forEach((btn) => { btn.disabled = amount.disabled; });
            }
        }
    } catch { /* The next refresh retries transient connection failures. */ }
    finally { window.setTimeout(refreshAuction, 2500); }
}
if (deadline?.dataset.stateUrl) window.setTimeout(refreshAuction, 2500);
