const region = document.querySelector(".advertisements");
const slides = [...region.querySelectorAll(".ad-slide")];
const dots = [...region.querySelectorAll(".ad-dots button")];
const dialog = region.querySelector(".ad-dialog");
const poster = dialog.querySelector("img");
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
let selected = 0;
let touchStart;
let lastSwipe = -Infinity;
let isClosing = false;
let activeAnimation = null;

function select(index) {
    selected = (index + slides.length) % slides.length;
    slides.forEach((slide, position) => {
        slide.hidden = position !== selected;
        dots[position].setAttribute("aria-pressed", String(position === selected));
    });
}

function computeOriginTransform(sourceImg) {
    const fromRect = sourceImg?.getBoundingClientRect();
    const toRect = poster.getBoundingClientRect();
    if (!fromRect || !toRect || !fromRect.width || !toRect.width) {
        return "translate(0px, 18px) scale(0.92)";
    }
    const dx = fromRect.left + fromRect.width / 2 - (toRect.left + toRect.width / 2);
    const dy = fromRect.top + fromRect.height / 2 - (toRect.top + toRect.height / 2);
    const scale = Math.max(0.28, Math.min(0.92, fromRect.width / toRect.width));
    return `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)})`;
}

function openDialog(slide) {
    const image = slide.querySelector("img");
    if (!image) return;
    if (activeAnimation) {
        activeAnimation.cancel();
        activeAnimation = null;
    }
    isClosing = false;
    poster.src = image.src;
    poster.alt = image.alt;
    dialog.querySelector("h2").textContent = slide.dataset.category + "の広告";
    dialog.classList.remove("is-open");
    dialog.showModal();

    if (motion.matches || typeof poster.animate !== "function") {
        dialog.classList.add("is-open");
        return;
    }

    const fromTransform = computeOriginTransform(image);
    requestAnimationFrame(() => {
        dialog.classList.add("is-open");
    });
    activeAnimation = poster.animate(
        [
            { transform: fromTransform, opacity: 0.35 },
            { transform: "translate(0px, 0px) scale(1)", opacity: 1 },
        ],
        {
            duration: 380,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "both",
        },
    );
    activeAnimation.finished
        .then(() => {
            if (activeAnimation) {
                activeAnimation.cancel();
                activeAnimation = null;
            }
        })
        .catch(() => {});
}

function closeDialog() {
    if (!dialog.open || isClosing) return;
    if (motion.matches || typeof poster.animate !== "function") {
        dialog.classList.remove("is-open");
        dialog.close();
        return;
    }

    isClosing = true;
    if (activeAnimation) {
        activeAnimation.cancel();
        activeAnimation = null;
    }
    const targetImg = slides[selected]?.querySelector("img");
    const toTransform = computeOriginTransform(targetImg);
    dialog.classList.remove("is-open");

    activeAnimation = poster.animate(
        [
            { transform: "translate(0px, 0px) scale(1)", opacity: 1 },
            { transform: toTransform, opacity: 0 },
        ],
        {
            duration: 240,
            easing: "cubic-bezier(0.4, 0, 0.2, 1)",
            fill: "forwards",
        },
    );
    activeAnimation.finished
        .catch(() => {})
        .finally(() => {
            if (activeAnimation) {
                activeAnimation.cancel();
                activeAnimation = null;
            }
            isClosing = false;
            if (dialog.open) dialog.close();
        });
}

region.querySelector(".ad-prev").addEventListener("click", () => select(selected - 1));
region.querySelector(".ad-next").addEventListener("click", () => select(selected + 1));
dots.forEach((dot, index) => dot.addEventListener("click", () => select(index)));
slides.forEach((slide) => slide.addEventListener("click", () => {
    if (performance.now() - lastSwipe < 400) return;
    openDialog(slide);
}));
dialog.querySelector(".ad-modal-stage").addEventListener("click", () => closeDialog());
dialog.addEventListener("cancel", (event) => {
    if (motion.matches || isClosing) return;
    event.preventDefault();
    closeDialog();
});
dialog.addEventListener("close", () => {
    dialog.classList.remove("is-open");
    isClosing = false;
    slides[selected].focus();
});
region.addEventListener("keydown", (event) => {
    if (dialog.open || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    select(selected + (event.key === "ArrowLeft" ? -1 : 1));
    slides[selected].focus();
});
const banner = region.querySelector(".banner");
banner.addEventListener("touchstart", (event) => {
    touchStart = event.changedTouches[0];
}, { passive: true });
banner.addEventListener("touchend", (event) => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.clientX;
    const dy = touch.clientY - touchStart.clientY;
    touchStart = undefined;
    if (Math.abs(dx) <= 50 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;
    lastSwipe = performance.now();
    select(selected + (dx < 0 ? 1 : -1));
}, { passive: true });
banner.addEventListener("touchcancel", () => { touchStart = undefined; });
window.setInterval(() => {
    if (!motion.matches && !region.matches(":hover, :focus-within") && !dialog.open && !document.hidden) {
        select(selected + 1);
    }
}, 6000);
