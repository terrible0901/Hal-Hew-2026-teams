const STORAGE_KEY = "artoak.catDrawTransition";
const MAX_AGE_MS = 8000;
const TOTAL_MS = 1340;
const REVEAL_MS = 480;

const BERET_COLORS = ["#e05363", "#f2b830", "#23a57c", "#3a8fd6", "#9a63cf"];
const PAINT_COLORS = ["#176378", "#e05363", "#f2b830", "#23a57c"];

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function buildCatSvg(index) {
  const beret = BERET_COLORS[index % BERET_COLORS.length];
  const paint = PAINT_COLORS[index % PAINT_COLORS.length];
  const happy = index % 3 === 0;
  return (
    `<svg viewBox="0 0 120 120" width="100%" height="100%" aria-hidden="true">` +
    `<path d="M28 58 C28 36 43 26 60 26 C77 26 92 36 92 58 C92 78 78 88 60 88 C42 88 28 78 28 58 Z" fill="#ffffff" stroke="#17353f" stroke-width="3.4"/>` +
    `<path d="M32 42 L26 18 L48 30 Z" fill="#ffffff" stroke="#17353f" stroke-width="3.2" stroke-linejoin="round"/>` +
    `<path d="M88 42 L94 18 L72 30 Z" fill="#176378" stroke="#17353f" stroke-width="3.2" stroke-linejoin="round"/>` +
    `<ellipse cx="52" cy="26" rx="19" ry="8.5" transform="rotate(-12 52 26)" fill="${beret}" stroke="#17353f" stroke-width="2.6"/>` +
    (happy
      ? `<path d="M40 57 Q46 50 52 57 M68 57 Q74 50 80 57" fill="none" stroke="#17353f" stroke-width="3.2" stroke-linecap="round"/>`
      : `<circle cx="46" cy="56" r="4.6" fill="#176378"/><circle cx="74" cy="56" r="4.6" fill="#176378"/><circle cx="44.5" cy="54.5" r="1.5" fill="#fff"/><circle cx="72.5" cy="54.5" r="1.5" fill="#fff"/>`) +
    `<circle cx="80" cy="65" r="3.6" fill="${paint}"/>` +
    `<circle cx="85" cy="60" r="2.2" fill="#f2b830"/>` +
    `<path d="M57 62 L63 62 L60 66 Z" fill="#e05363"/>` +
    `<path d="M53 68 Q56.5 72.5 60 68 Q63.5 72.5 67 68" fill="none" stroke="#17353f" stroke-width="2.6" stroke-linecap="round"/>` +
    `<path d="M18 59 L31 61 M18 66 L31 65 M102 59 L89 61 M102 66 L89 65" stroke="#17353f" stroke-width="2.3" stroke-linecap="round"/>` +
    `</svg>`
  );
}

function createOverlay(initialStateClass) {
  document.getElementById("artoak-cat-transition")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "artoak-cat-transition";
  overlay.className = `cat-transition-overlay ${initialStateClass}`;
  overlay.setAttribute("aria-hidden", "true");

  const curtain = document.createElement("div");
  curtain.className = "cat-transition-curtain";

  const stage = document.createElement("div");
  stage.className = "cat-transition-stage";

  const grid = document.createElement("div");
  grid.className = "cat-transition-grid";
  const stageW = window.innerWidth * 1.84;
  const stageH = window.innerHeight * 1.84;
  const cols = Math.max(12, Math.ceil(stageW / 140));
  const rows = Math.max(10, Math.ceil(stageH / 106));
  const total = Math.min(260, cols * rows);
  for (let i = 0; i < total; i++) {
    const cell = document.createElement("div");
    cell.className = "cat-transition-cell";
    cell.style.setProperty("--cat-spin-dur", `${(1.15 + (i % 5) * 0.18).toFixed(2)}s`);
    cell.style.setProperty("--cat-spin-dir", i % 2 === 0 ? "normal" : "reverse");
    cell.innerHTML = buildCatSvg(i);
    grid.appendChild(cell);
  }

  const badge = document.createElement("div");
  badge.className = "cat-transition-badge";
  badge.textContent = "ART OAK";

  stage.appendChild(grid);
  curtain.appendChild(stage);
  curtain.appendChild(badge);
  overlay.appendChild(curtain);
  document.body.appendChild(overlay);
  return overlay;
}

export function markCatTransitionPending() {
  if (prefersReducedMotion()) return;
  try {
    sessionStorage.setItem(STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors in private browsing modes.
  }
}

export function hasPendingCatTransition() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < MAX_AGE_MS;
  } catch {
    return false;
  }
}

/**
 * Plays ONE continuous, unbroken swirling Atelier Cat transition on the target page:
 * wipe-in -> hold (cats spinning seamlessly without reset) -> wipe-out.
 */
export function playCatTransitionFull() {
  const pending = hasPendingCatTransition();
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }

  if (!pending || prefersReducedMotion()) {
    document.documentElement.classList.remove("is-cat-entering");
    document.getElementById("artoak-cat-transition")?.remove();
    return Promise.resolve(false);
  }

  const overlay = createOverlay("is-playing");

  return new Promise((resolve) => {
    window.setTimeout(() => {
      document.documentElement.classList.remove("is-cat-entering");
    }, REVEAL_MS);

    window.setTimeout(() => {
      overlay.remove();
      resolve(true);
    }, TOTAL_MS + 20);
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      document.documentElement.classList.remove("is-cat-entering");
      document.getElementById("artoak-cat-transition")?.remove();
    }
  });
}
