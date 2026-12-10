// Experience: the lime line of the timeline follows the scroll and lights each node it reaches,
// then the tools grid pops in when it enters the viewport.
function initExperience(): void {
  const section = document.getElementById("experience");
  if (!section) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const timeline = section.querySelector<HTMLElement>(".xp-timeline");
  const fill = section.querySelector<HTMLElement>(".xp-fill");
  const head = section.querySelector<HTMLElement>(".xp-head");
  const items = timeline ? Array.from(timeline.querySelectorAll<HTMLElement>(".xp-item")) : [];
  const nodes = items
    .map((item) => item.querySelector<HTMLElement>(".xp-node"))
    .filter((node): node is HTMLElement => node !== null);

  if (timeline && fill && head && nodes.length > 1 && nodes.length === items.length && !reduce) {
    let offsets: number[] = [];
    let first = 0;
    let length = 0;
    let current: number | null = null;
    let lit = -1;
    let queued = false;

    const measure = (): void => {
      const top = timeline.getBoundingClientRect().top;
      const centers = nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return rect.top + rect.height / 2 - top;
      });
      first = centers[0];
      length = Math.max(0, centers[centers.length - 1] - first);
      offsets = centers.map((center) => center - first);
      fill.style.top = `${first}px`;
      fill.style.height = `${length}px`;
      head.style.top = `${first - 5}px`;
    };

    const request = (): void => {
      if (!queued) {
        queued = true;
        window.requestAnimationFrame(frame);
      }
    };

    const frame = (): void => {
      queued = false;
      // The line ends where 60 % of the viewport height crosses the rail (70 % in the one-column layout).
      const raw =
        window.innerHeight * (window.innerWidth < 960 ? 0.7 : 0.6) -
        (timeline.getBoundingClientRect().top + first);
      const goal = Math.max(-80, Math.min(length + 80, raw));
      let value = current === null ? goal : current + (goal - current) * 0.22;
      if (Math.abs(goal - value) < 0.5) value = goal;
      current = value;
      const drawn = Math.max(0, Math.min(length, value));
      fill.style.transform = `scaleY(${(length ? drawn / length : 0).toFixed(4)})`;
      head.style.transform = `translate3d(0,${drawn.toFixed(1)}px,0)`;
      timeline.classList.toggle("is-drawing", value > 0 && value < length);
      let count = 1; // the first node is the origin of the line: always lit
      for (let i = 1; i < offsets.length; i++) {
        if (value >= offsets[i] - 1) count = i + 1;
      }
      if (count !== lit) {
        lit = count;
        items.forEach((item, index) => item.classList.toggle("is-on", index < count));
      }
      if (value !== goal) request();
    };

    const refresh = (): void => {
      measure();
      request();
    };
    timeline.classList.add("is-live");
    measure();
    frame();
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", refresh);
    window.addEventListener("load", refresh);
    if ("ResizeObserver" in window) new ResizeObserver(refresh).observe(timeline);
  }

  // Tools: quick stagger when the grid enters the viewport.
  const tools = section.querySelector<HTMLElement>(".xp-tools");
  if (tools && !reduce && "IntersectionObserver" in window) {
    tools.classList.add("is-armed");
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          tools.classList.add("is-in");
          seen.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    seen.observe(tools);
  }
}

initExperience();
