
import {


  getDrawingTheme,


} from "../features/drawing-settings-data.js";



import {
  storageKeys,
} from "../features/local-storage.js";

import {
  draftCreationStorageKey,
} from "../features/listing-metadata.js";







import { createDrawingSaveDialog } from "../common/image-save-dialog.js";

import QRCode from "../common/qr-code.js";




let image = "";



let theme = "food";









const errorMessage = document.querySelector("#complete-error");

const saveButton = document.querySelector("#complete-save");

const publishForm = document.querySelector("#complete-publish");

const publishButton = document.querySelector("#complete-publish-button");

const publishLabel = publishButton?.querySelector(".complete-publish-label");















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

if (publishButton) {
  publishButton.disabled = !image;
}




const qrUploadCache = new Map();

const flaskQrSaveClient = {
  async save(framedImage, { signal } = {}) {
    signal?.throwIfAborted();
    if (qrUploadCache.has(framedImage)) {
      return qrUploadCache.get(framedImage);
    }

    const pngBlob = await toPngBlob(framedImage);
    signal?.throwIfAborted();
    if (pngBlob.size > MAX_UPLOAD_BYTES) {
      throw new Error(
        "画像サイズが上限（5MB）を超えているためQR共有できません。端末に保存をご利用ください。",
      );
    }

    const fd = new FormData();
    fd.append("image", pngBlob, "drawing.png");

    const response = await fetch("/upload_image", {
      method: "POST",
      body: fd,
      credentials: "same-origin",
      signal,
    });
    signal?.throwIfAborted();

    const contentType = response.headers.get("content-type") ?? "";
    if (response.redirected && !contentType.includes("application/json")) {
      throw new Error(
        "QR共有にはログインが必要です。ログイン後に再度お試しください。",
      );
    }

    const payload = contentType.includes("application/json")
      ? await response.json().catch(() => null)
      : null;

    if (response.status === 413) {
      throw new Error(
        "画像サイズが上限（5MB）を超えているためQR共有できません。",
      );
    }

    if (!response.ok || !payload?.ok || typeof payload.filename !== "string") {
      throw new Error(
        "QR共有用の画像をアップロードできませんでした。端末に保存は引き続き利用できます。",
      );
    }

    const link = new URL(
      `/drawings/${encodeURIComponent(payload.filename)}`,
      window.location.origin,
    ).href;

    const qr = await QRCode.toDataURL(link, {
      width: 320,
      margin: 4,
      errorCorrectionLevel: "M",
    });
    signal?.throwIfAborted();

    const result = {
      id: payload.filename.replace(/\.png$/i, ""),
      image: framedImage,
      qr,
      link,
      revoked: false,
      canRevoke: false,
    };
    qrUploadCache.set(framedImage, result);
    return result;
  },
  async revoke() {
    throw new Error("この環境ではQR共有の取り消しに対応していません。");
  },
};

createDrawingSaveDialog({
  dialog: document.querySelector("#complete-save-dialog"),
  trigger: saveButton,
  getImage: () => image,
  client: flaskQrSaveClient,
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




const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_MINUTES = new Set([5, 10, 15, 20]);
const PUBLISH_ERROR_MESSAGES = {
  "invalid duration": "開催時間は5・10・15・20分から選択してください。",
  "invalid image": "PNG画像の送信に失敗しました。もう一度お試しください。",
  "db error":
    "出品の保存中にエラーが発生しました。描画画面からやり直すか、時間をおいて再度お試しください。",
};

async function toPngBlob(source) {
  const response = await fetch(source);
  if (!response.ok) {
    throw new Error("image_load_failed");
  }
  const blob = await response.blob();
  if (blob.type === "image/png" && blob.size > 0) {
    return blob;
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image_decode_failed"));
      el.src = objectUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("canvas_context_unavailable");
    }
    ctx.drawImage(img, 0, 0);
    const pngBlob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!pngBlob || pngBlob.size === 0) {
      throw new Error("png_encode_failed");
    }
    return pngBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function clearDraftStorage() {
  try {
    sessionStorage.removeItem(storageKeys.lastDrawing);
    sessionStorage.removeItem(storageKeys.lastTheme);
    sessionStorage.removeItem(storageKeys.lastDrawingDuration);
    sessionStorage.removeItem(draftCreationStorageKey);
  } catch {
    // Ignore storage cleanup failures after a successful server save.
  }
}

let isPublishing = false;

if (publishForm && publishButton) {
  const defaultPublishText =
    publishLabel?.textContent?.trim() || "作品を出品する";

  publishForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isPublishing) return;

    setError("");
    updateDescriptionCount();

    if (!publishForm.reportValidity()) return;

    if (!image) {
      setError("作品データがありません。描画画面から作品を完成させてください。");
      publishButton.disabled = true;
      return;
    }

    const formData = new FormData(publishForm);
    const title = String(formData.get("title") ?? "").trim();
    if (!title) {
      setError("作品名を入力してください。");
      publishForm.elements.title?.focus();
      return;
    }
    formData.set("title", title);

    const minutes = Number(formData.get("minutes"));
    if (!ALLOWED_MINUTES.has(minutes)) {
      setError(PUBLISH_ERROR_MESSAGES["invalid duration"]);
      return;
    }

    isPublishing = true;
    let navigating = false;
    publishButton.disabled = true;
    publishButton.setAttribute("aria-busy", "true");
    if (publishLabel) {
      publishLabel.textContent = "出品中…";
    }

    try {
      const pngBlob = await toPngBlob(image);
      if (pngBlob.size > MAX_UPLOAD_BYTES) {
        setError("画像サイズが上限（5MB）を超えているため出品できません。");
        return;
      }

      formData.set("image", pngBlob, "drawing.png");

      const actionUrl = publishForm.getAttribute("action") || "/post_art";
      const response = await fetch(actionUrl, {
        method: "POST",
        body: formData,
        credentials: "same-origin",
      });

      const contentType = response.headers.get("content-type") ?? "";
      if (response.redirected && !contentType.includes("application/json")) {
        navigating = true;
        window.location.assign(response.url);
        return;
      }

      let payload = null;
      if (contentType.includes("application/json")) {
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }
      }

      if (response.status === 413) {
        setError("画像サイズが上限（5MB）を超えているため出品できません。");
        return;
      }

      if (!response.ok || !payload?.ok) {
        const message =
          PUBLISH_ERROR_MESSAGES[payload?.error] ??
          "作品の出品に失敗しました。通信状況を確認してもう一度お試しください。";
        setError(message);
        return;
      }

      clearDraftStorage();
      try {
        sessionStorage.setItem(
          "artoak.pendingToast",
          JSON.stringify({
            category: "success",
            message: `「${title}」を出品しました！`,
          }),
        );
      } catch {
        // Ignore storage errors if sessionStorage is unavailable.
      }
      navigating = true;
      const destination =
        typeof payload.redirect === "string" && payload.redirect
          ? payload.redirect
          : "/";
      window.location.assign(destination);
    } catch {
      setError(
        "作品の出品に失敗しました。通信状況を確認してもう一度お試しください。",
      );
    } finally {
      if (!navigating) {
        isPublishing = false;
        publishButton.disabled = !image;
        publishButton.removeAttribute("aria-busy");
        if (publishLabel) {
          publishLabel.textContent = defaultPublishText;
        }
      }
    }
  });
}
