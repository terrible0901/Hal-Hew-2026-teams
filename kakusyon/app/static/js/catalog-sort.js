(() => {
  const select = document.querySelector("[data-catalog-sort]");
  const grid = document.querySelector(".catalog [data-auction-list]");
  if (!select || !grid) return;

  const cards = Array.from(grid.children).filter((el) =>
    el.classList.contains("artwork-card-shell"),
  );
  if (cards.length < 2) return;

  const indexMap = new WeakMap();
  cards.forEach((card, index) => indexMap.set(card, index));

  function readPrice(card) {
    if (card.dataset.price !== undefined) {
      const value = Number(card.dataset.price);
      if (Number.isFinite(value)) return value;
    }
    const text = card.querySelector(".artwork-card-price")?.textContent ?? "";
    const parsed = Number(text.replace(/[^\d.-]/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function readRemaining(card) {
    if (card.dataset.remaining !== undefined) {
      const value = Number(card.dataset.remaining);
      if (Number.isFinite(value)) return value;
    }
    const el = card.querySelector("[data-remaining-seconds]");
    if (el) {
      const value = Number(el.dataset.remainingSeconds);
      if (Number.isFinite(value)) return value;
    }
    return Number.MAX_SAFE_INTEGER;
  }

  const comparators = {
    ending: (a, b) =>
      readRemaining(a) - readRemaining(b) || indexMap.get(a) - indexMap.get(b),
    "price-asc": (a, b) =>
      readPrice(a) - readPrice(b) || indexMap.get(a) - indexMap.get(b),
    "price-desc": (a, b) =>
      readPrice(b) - readPrice(a) || indexMap.get(a) - indexMap.get(b),
  };

  function syncUrl(mode) {
    try {
      const url = new URL(window.location.href);
      if (mode === "ending") {
        url.searchParams.delete("sort");
      } else {
        url.searchParams.set("sort", mode);
      }
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    } catch {
      // Ignore history errors in restricted contexts.
    }
  }

  function applySort(mode, { animate = true, updateUrl = true } = {}) {
    const sortKey = Object.prototype.hasOwnProperty.call(comparators, mode)
      ? mode
      : "ending";
    if (select.value !== sortKey) {
      select.value = sortKey;
    }

    const sorted = [...cards].sort(comparators[sortKey]);
    const reorder = () => grid.replaceChildren(...sorted);

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (
      animate &&
      !reducedMotion &&
      typeof document.startViewTransition === "function"
    ) {
      try {
        const transition = document.startViewTransition(reorder);
        transition?.finished?.catch(() => {});
      } catch {
        reorder();
      }
    } else {
      reorder();
    }

    if (updateUrl) {
      syncUrl(sortKey);
    }
  }

  const initialMode = new URLSearchParams(window.location.search).get("sort");
  if (initialMode && Object.prototype.hasOwnProperty.call(comparators, initialMode)) {
    applySort(initialMode, { animate: false, updateUrl: false });
  }

  select.addEventListener("change", () => {
    applySort(select.value, { animate: true, updateUrl: true });
  });
})();
