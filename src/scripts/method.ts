// Method: the lime line follows the scroll (requestAnimationFrame, eased) and lights each station it reaches.
function initMethod(): void {
  const flow = document.querySelector<HTMLElement>("#methode .mt-flow");
  if (!flow) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const rail = flow.querySelector<HTMLElement>(".mt-rail");
  const fill = flow.querySelector<HTMLElement>(".mt-rail-fill");
  const head = flow.querySelector<HTMLElement>(".mt-rail-head");
  const steps = Array.from(flow.querySelectorAll<HTMLElement>(".mt-step"));
  if (!rail || !fill || !head || steps.length === 0) return;
  const nodes = steps.map((step) => step.querySelector<HTMLElement>(".mt-node"));
  const vertical = window.matchMedia("(max-width: 959px)");
  let current = 0;
  let raf = 0;
  let near = !("IntersectionObserver" in window);

  flow.classList.add("mt-live");

  function frame(): void {
    raf = 0;
    const box = rail!.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight;
    const down = vertical.matches;
    const length = Math.max(1, down ? box.height : box.width);
    // Vertical rail: the head stays at 62 % of the viewport.
    // Horizontal rail: drawn while it climbs from 80 % to 50 % of the viewport.
    let target = down ? (vh * 0.62 - box.top) / length : (vh * 0.8 - box.top) / (vh * 0.3);
    target = Math.min(1, Math.max(0, target));
    const gap = target - current;
    current = Math.abs(gap) < 0.0008 ? target : current + gap * 0.14;
    const pct = `${(current * 100).toFixed(2)}%`;
    fill!.style.transform = `${down ? "scaleY(" : "scaleX("}${current.toFixed(4)})`;
    head!.style.transform = down ? `translate3d(0,${pct},0)` : `translate3d(${pct},0,0)`;
    steps.forEach((step, index) => {
      const node = nodes[index];
      if (!node) return;
      const dot = node.getBoundingClientRect();
      const at = down
        ? (dot.top + dot.height / 2 - box.top) / length
        : (dot.left + dot.width / 2 - box.left) / length;
      step.classList.toggle("is-lit", current > 0.002 && current >= at - 0.003);
    });
    if (current !== target) raf = window.requestAnimationFrame(frame);
  }

  function request(): void {
    if (!raf && near) raf = window.requestAnimationFrame(frame);
  }

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      (entries) => {
        near = entries[entries.length - 1].isIntersecting;
        request();
      },
      { rootMargin: "240px 0px" },
    ).observe(flow);
  }
  window.addEventListener("scroll", request, { passive: true });
  window.addEventListener("resize", request);
  window.addEventListener("load", request);
  vertical.addEventListener("change", request);
  request();
}

initMethod();
