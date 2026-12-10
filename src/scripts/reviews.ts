// Reviews: touch screens have no hover, so the window of the card that crosses the middle of the screen is straightened.
function initReviews(): void {
  const cells = document.querySelectorAll<HTMLElement>("#avis .av-cell");
  if (cells.length === 0 || !("IntersectionObserver" in window)) return;
  if (!window.matchMedia("(hover: none)").matches) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const watcher = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => entry.target.classList.toggle("is-front", entry.isIntersecting));
    },
    { rootMargin: "-46% 0px -46% 0px", threshold: 0 },
  );
  cells.forEach((cell) => watcher.observe(cell));
}

initReviews();
