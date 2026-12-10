// Wall of screens (hero): repeat each column's set so the vertical loop is seamless, then let it run.
// The motion itself is CSS (`.wall.is-live` in site.css); it pauses while the wall is out of the viewport.
const wall = document.querySelector<HTMLElement>(".wall");

if (wall) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  wall.querySelectorAll<HTMLElement>(".wall-col").forEach((col) => {
    const track = col.querySelector<HTMLElement>(".wall-track");
    const set = track?.firstElementChild;
    if (!track || !set) return;
    const copies = Number.parseInt(col.dataset.copies ?? "", 10) || 3;
    for (let i = 1; i < copies; i++) track.appendChild(set.cloneNode(true));
    track.style.setProperty("--n", String(copies));
  });

  if (!reduce) {
    wall.classList.add("is-live");
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        const entry = entries[0];
        if (entry) wall.classList.toggle("is-away", !entry.isIntersecting);
      }).observe(wall);
    }
  }
}
