export function formatRemainingTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    if (hours >= 24) return `${Math.floor(hours / 24)}日${hours % 24}時間`;
    if (hours > 0) return `${hours}時間${minutes % 60}分`;
    if (minutes > 0) return `${minutes}分${seconds % 60}秒`;
    return `${Math.max(0, seconds)}秒`;
}

// Each list response contains the time remaining when MariaDB read the auctions.
export function startCountdowns(list, receivedAt, refreshList) {
    const timers = Array.from(list.querySelectorAll("[data-remaining-seconds]"), element => ({
        element,
        deadline: receivedAt + Number(element.dataset.remainingSeconds) * 1000,
    }));
    if (!timers.length) return;

    let timeout;
    function update() {
        clearTimeout(timeout);
        if (document.hidden) return;

        const now = Date.now();
        let expired = false;
        for (const {element, deadline} of timers) {
            const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
            element.textContent = `残り ${formatRemainingTime(seconds)}`;
            if (!seconds) expired = true;
        }
        if (expired) {
            document.removeEventListener("visibilitychange", update);
            window.removeEventListener("pageshow", update);
            refreshList();
        } else {
            timeout = setTimeout(update, 1000);
        }
    }
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    update();
}

const list = document.querySelector("[data-auction-list]");
if (list) {
    const navigation = performance.getEntriesByType("navigation")[0];
    const receivedAt = navigation ? performance.timeOrigin + navigation.responseStart : Date.now();
    startCountdowns(list, receivedAt, () => location.reload());
}
