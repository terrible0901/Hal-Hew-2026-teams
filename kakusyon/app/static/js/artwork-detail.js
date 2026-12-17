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
const bidError = document.getElementById("bid-error");
const bidFeedback = document.getElementById("bid-feedback");
const artworkTitle = document.querySelector("[data-art-title]").textContent;
let pendingForm = null;
let submittingBid = false;

function setBidMessage({ error = "", success = "" } = {}) {
    if (bidError) {
        bidError.textContent = error;
        bidError.hidden = !error;
    }
    if (bidFeedback) {
        bidFeedback.textContent = success;
        bidFeedback.hidden = !success;
    }
}

function pulsePriceDisplay() {
    const priceEl = document.querySelector("[data-auction-price]");
    if (!priceEl) return;
    priceEl.classList.remove("is-price-updated");
    void priceEl.offsetWidth;
    priceEl.classList.add("is-price-updated");
}

function showBidToast(message) {
    let toast = document.getElementById("bid-floating-toast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "bid-floating-toast";
        toast.className = "bid-floating-toast";
        toast.setAttribute("role", "status");
        toast.setAttribute("aria-live", "polite");
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.remove("is-visible");
    void toast.offsetWidth;
    toast.classList.add("is-visible");
    window.clearTimeout(toast._hideTimer);
    toast._hideTimer = window.setTimeout(() => {
        toast.classList.remove("is-visible");
    }, 3600);
}

function updateSubmitLabel(form) {
    const submitBtn = form?.querySelector("[data-bid-submit]");
    const amount = form?.elements?.bid_amount;
    if (!submitBtn || submitBtn.dataset.loggedIn !== "1") return;
    const val = Number(amount?.value);
    if (Number.isFinite(val) && val > 0 && !amount.disabled) {
        submitBtn.textContent = `${val.toLocaleString("ja-JP")}pt で入札する`;
    } else {
        submitBtn.textContent = "この金額で入札する";
    }
}

function syncQuickStepPreviews(currentPrice, disabled) {
    const form = document.querySelector("[data-bid-form]");
    const max = Number(form?.elements?.bid_amount?.max) || 2147483647;
    quickStepButtons.forEach((btn) => {
        btn.disabled = disabled;
        const step = Number(btn.dataset.bidStep) || 0;
        const preview = btn.querySelector("[data-bid-preview]");
        if (preview && Number.isFinite(currentPrice)) {
            const target = Math.min(max, currentPrice + step);
            preview.textContent = `${target.toLocaleString("ja-JP")}pt`;
        }
    });
}

function syncBidPriceUI(newPrice, remaining = 1) {
    const priceEl = document.querySelector("[data-auction-price]");
    if (priceEl) {
        priceEl.textContent = Number(newPrice).toLocaleString("ja-JP") + "pt";
    }
    const autoLimit = document.querySelector('input[name="maximum"]');
    if (autoLimit) {
        autoLimit.min = newPrice + 1;
        autoLimit.disabled = remaining <= 0 || newPrice >= Number(autoLimit.max);
    }
    const form = document.querySelector("[data-bid-form]");
    if (form) {
        const amount = form.elements.bid_amount;
        if (form.elements.seen_price) {
            form.elements.seen_price.value = String(newPrice);
        }
        amount.min = newPrice + 1;
        amount.disabled = remaining <= 0 || newPrice >= Number(amount.max);
        amount.value = amount.disabled ? "" : String(newPrice + 1);
        const submitBtn = form.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = amount.disabled;
        syncQuickStepPreviews(Number(newPrice), amount.disabled);
        updateSubmitLabel(form);
    }
}

document.querySelectorAll("form[data-confirm]").forEach(form => {
    form.addEventListener("submit", event => {
        event.preventDefault();
        if (submittingBid) return;
        const action = form.dataset.action;
        if (action === "bid") {
            setBidMessage();
            if (!form.reportValidity()) return;
        }
        pendingForm = form;
        const fields = form.elements;
        let detail = "「" + artworkTitle + "」の出品を取り消します。";
        if (action === "bid") {
            detail = "「" + artworkTitle + "」に" + Number(fields.bid_amount.value).toLocaleString("ja-JP") + "ptで入札します。";
        } else if (action === "relist") {
            detail = "「" + artworkTitle + "」を開始価格" + Number(fields.price.value).toLocaleString("ja-JP") + "pt、開催時間" + fields.minutes.value + "分で再出品します。";
        }
        dialog.querySelector("h2").textContent = form.dataset.confirm;
        dialog.querySelector("p").textContent = detail;
        confirmButton.textContent = {bid:"入札する", cancel:"取り消す", relist:"再出品する"}[action];
        confirmButton.dataset.mode = action;
        confirmButton.disabled = false;
        backButton.textContent = action === "cancel" ? "出品を続ける" : "戻る";
        dialog.showModal();
    });
});

confirmButton.addEventListener("click", async () => {
    if (submittingBid || !pendingForm || pendingForm.dataset.action !== "bid") return;
    const form = pendingForm;
    submittingBid = true;
    confirmButton.disabled = true;
    backButton.disabled = true;
    confirmButton.textContent = "入札中…";
    setBidMessage();

    try {
        const actionUrl = form.getAttribute("action") || "/post_bid";
        const response = await fetch(actionUrl, {
            method: "POST",
            body: new FormData(form),
            credentials: "same-origin",
        });

        const contentType = response.headers.get("content-type") || "";
        if (response.redirected && !contentType.includes("application/json")) {
            if (response.url.includes("login=required") || response.url.includes("/login_page")) {
                window.location.assign(response.url);
                return;
            }
            dialog.close();
            setBidMessage({ success: "入札を送信しました。" });
            refreshAuction();
            return;
        }

        const payload = contentType.includes("application/json")
            ? await response.json().catch(() => null)
            : null;

        if (!response.ok || !payload?.ok) {
            dialog.close();
            const message =
                typeof payload?.error === "string" && payload.error
                    ? payload.error
                    : "入札を処理できませんでした。時間をおいて再度お試しください。";
            setBidMessage({ error: message });
            if (response.status === 409) {
                refreshAuction();
            }
            return;
        }

        dialog.close();
        const nextPrice = Number(payload.current_price);
        if (Number.isFinite(nextPrice)) {
            syncBidPriceUI(nextPrice);
            pulsePriceDisplay();
        }
        if (currentUserId) {
            lastWinnerId = currentUserId;
            updateLeadBadge(currentUserId, false);
        }
        const parts = [`${Number(payload.current_price).toLocaleString("ja-JP")}pt で入札しました。`];
        if (Number.isFinite(Number(payload.consumed_points)) && Number.isFinite(Number(payload.point_balance))) {
            parts.push(
                `（消費 ${Number(payload.consumed_points).toLocaleString("ja-JP")}pt・残り残高 ${Number(payload.point_balance).toLocaleString("ja-JP")}pt）`,
            );
        }
        setBidMessage({ success: parts.join("") });
        showBidToast(`「${artworkTitle}」に ${Number(payload.current_price).toLocaleString("ja-JP")}pt で入札しました！`);
    } catch {
        dialog.close();
        setBidMessage({ error: "通信エラーが発生しました。最新価格を確認して再度お試しください。" });
    } finally {
        submittingBid = false;
        backButton.disabled = false;
        confirmButton.textContent = "入札する";
        confirmButton.disabled = false;
    }
});

backButton.addEventListener("click", () => {
    if (!submittingBid) dialog.close();
});
dialog.addEventListener("cancel", (event) => {
    if (submittingBid) event.preventDefault();
});
dialog.addEventListener("close", () => { pendingForm = null; });
window.addEventListener("pageshow", event => {
    if (event.persisted && dialog.open) dialog.close();
});

const deadline = document.querySelector("[data-state-url]");
const statusBadge = document.querySelector("[data-auction-status]");
const currentUserId = deadline?.dataset.currentUserId ? Number(deadline.dataset.currentUserId) : null;
let lastWinnerId = deadline?.dataset.initialWinnerId ? Number(deadline.dataset.initialWinnerId) : null;
let triggeredStatusSync = false;
const quickStepButtons = Array.from(document.querySelectorAll("[data-bid-step]"));

function updateLeadBadge(winnerId, wasLeading) {
    if (!statusBadge || !currentUserId) return;
    if (winnerId && winnerId === currentUserId) {
        statusBadge.textContent = "あなたが最高入札中です";
        statusBadge.classList.remove("is-outbid", "is-unsold", "is-winner-self");
        statusBadge.classList.add("is-leading");
        statusBadge.hidden = false;
    } else if (wasLeading && winnerId && winnerId !== currentUserId) {
        statusBadge.textContent = "他のユーザーに上回られました";
        statusBadge.classList.remove("is-leading", "is-unsold", "is-winner-self");
        statusBadge.classList.add("is-outbid");
        statusBadge.hidden = false;
    }
}

const bidForm = document.querySelector("[data-bid-form]");
if (bidForm?.elements?.bid_amount) {
    bidForm.elements.bid_amount.addEventListener("input", () => updateSubmitLabel(bidForm));
    updateSubmitLabel(bidForm);
}

quickStepButtons.forEach((button) => {
    button.addEventListener("click", () => {
        const form = button.closest("[data-bid-form]");
        const amount = form?.elements?.bid_amount;
        if (!amount || amount.disabled) return;
        const step = Number(button.dataset.bidStep) || 0;
        const min = Number(amount.min) || 1;
        const max = Number(amount.max) || 2147483647;
        const seenPrice = Number(form.elements.seen_price?.value);
        const currentPrice = Number.isFinite(seenPrice) ? seenPrice : Math.max(0, min - 1);
        const next = Math.min(max, Math.max(min, currentPrice + step));
        amount.value = String(next);
        updateSubmitLabel(form);
        form.requestSubmit();
    });
});

let refreshTimerId = null;
async function refreshAuction() {
    if (!deadline?.dataset.stateUrl) return;
    if (refreshTimerId) {
        window.clearTimeout(refreshTimerId);
        refreshTimerId = null;
    }
    try {
        if (document.hidden) return;
        const response = await fetch(deadline.dataset.stateUrl, {cache:"no-store"});
        if (!response.ok) return;
        const state = await response.json();
        if (state.status !== deadline.dataset.initialState) { location.reload(); return; }
        if (state.remaining <= 0 && state.status === "active" && !triggeredStatusSync) {
            triggeredStatusSync = true;
            await fetch("/", { credentials: "same-origin", cache: "no-store" }).catch(() => {});
            const refreshed = await fetch(deadline.dataset.stateUrl, { cache: "no-store" }).catch(() => null);
            if (refreshed?.ok) {
                const nextState = await refreshed.json().catch(() => null);
                if (nextState && nextState.status !== deadline.dataset.initialState) {
                    location.reload();
                    return;
                }
            }
        }
        const nextWinnerId = state.winner_id ? Number(state.winner_id) : null;
        const wasLeading = Boolean(currentUserId && lastWinnerId === currentUserId);
        if (nextWinnerId !== lastWinnerId) {
            lastWinnerId = nextWinnerId;
            updateLeadBadge(nextWinnerId, wasLeading);
        }
        document.querySelector("[data-auction-time]").textContent =
            state.remaining <= 0 ? "終了・結果確定待ち" : formatRemainingTime(state.remaining);
        const form = document.querySelector("[data-bid-form]");
        const prevSeen = form ? Number(form.elements.seen_price.value) : null;
        const changed = prevSeen !== null && prevSeen !== state.current_price;
        document.querySelector("[data-auction-price]").textContent =
            Number(state.current_price).toLocaleString("ja-JP") + "pt";
        if (changed) {
            pulsePriceDisplay();
        }
        const autoLimit = document.querySelector('input[name="maximum"]');
        if (autoLimit) {
            autoLimit.min = state.current_price + 1;
            autoLimit.disabled = state.remaining <= 0 || state.current_price >= Number(autoLimit.max);
        }
        if (form) {
            const amount = form.elements.bid_amount;
            if (changed || state.remaining <= 0) {
                const closedForChange = dialog.open && pendingForm === form && !submittingBid;
                if (closedForChange) dialog.close();
                form.elements.seen_price.value = state.current_price;
                amount.min = state.current_price + 1;
                amount.disabled = state.remaining <= 0 || state.current_price >= Number(amount.max);
                amount.value = amount.disabled ? "" : Math.max(state.current_price + 1, Number(amount.value));
                form.querySelector('button[type="submit"]').disabled = amount.disabled;
                quickStepButtons.forEach((btn) => { btn.disabled = amount.disabled; });
                const formattedPrice = Number(state.current_price).toLocaleString("ja-JP");
                if (state.remaining <= 0) {
                    setBidMessage({ error: "受付時間を終了しました。結果確定をお待ちください。" });
                } else if (closedForChange) {
                    setBidMessage({ error: `価格が ${formattedPrice}pt に更新されたため確認画面を閉じました。最新価格を確認して再度お試しください。` });
                } else if (changed) {
                    setBidMessage({ success: `現在価格が ${formattedPrice}pt に更新されました。` });
                }
            }
        }
    } catch { /* The next refresh retries transient connection failures. */ }
    finally { refreshTimerId = window.setTimeout(refreshAuction, 2500); }
}
if (deadline?.dataset.stateUrl) refreshTimerId = window.setTimeout(refreshAuction, 2500);
