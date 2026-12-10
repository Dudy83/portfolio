import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { Logo, Scene, type ProjectLogoImage, type StageScene } from "@/components/home/projects/parts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Project, ProjectSlug, ProjectView } from "@/data/projects";
import "@/styles/sections/projects.css";

export type {
  ProjectImage,
  ProjectLogoImage,
  StageFrame,
  StageScene,
  StageSite,
} from "@/components/home/projects/parts";

/** A project of `src/data/projects.ts` with its logos and screens resolved to optimised images. */
export interface StageProject extends Omit<Project, "tabLogo" | "logo" | "scenes"> {
  tabLogo: ProjectLogoImage;
  logo: ProjectLogoImage;
  scenes: StageScene[];
}

interface Props {
  projects: StageProject[];
  labels: { tabs: string; stack: string; kindSeparator: string };
}

/** Time the leaving and entering classes stay on the panels (the longest of their animations, plus margin). */
const SETTLE_MS = 700;
/** Share of the stage that must be in view for the automatic rotation to run. */
const IN_VIEW_RATIO = 0.35;
/** Distance from the viewport at which every screen of the section starts loading. */
const WARM_MARGIN = "900px 0px";

interface Swap {
  from: ProjectSlug;
  to: ProjectSlug;
}

/**
 * Réalisations: one tab per project and one stage per project (Radix tabs, every panel rendered with
 * `forceMount`; projects.css hides the closed ones from `data-state`, and stacks them all without JavaScript).
 * Inside a project a single-choice toggle group switches between two views. The tabs rotate on their own,
 * driven by the end of the `rz-fill` animation of the active tab, until the visitor interacts with the section.
 */
export default function ProjectsIsland({ projects, labels }: Props) {
  const slugs = projects.map((project) => project.slug);
  const [current, setCurrent] = useState<ProjectSlug>(slugs[0]);
  const [swap, setSwap] = useState<Swap | null>(null);
  const [dir, setDir] = useState<number | null>(null);
  const [views, setViews] = useState<Partial<Record<ProjectSlug, ProjectView>>>({});
  const [auto, setAuto] = useState({ on: false, inView: false, hover: false, focus: false });

  const listRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef(current);
  const autoOnRef = useRef(false);
  const reduceRef = useRef(false);
  const swapTimer = useRef<number | undefined>(undefined);
  const landingPanel = useRef<ProjectSlug | null>(null);

  useEffect(() => {
    if (landingPanel.current !== current) return;
    landingPanel.current = null;
    const panel = document.getElementById(`projet-${current}`);
    const stage = stageRef.current;
    if (!panel || !stage) return;
    // Land where the anchor jump would: the stage may still be offset by its scroll reveal.
    const reveal = new DOMMatrixReadOnly(getComputedStyle(stage).transform).m42;
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const top = window.scrollY + panel.getBoundingClientRect().top - reveal - padding;
    window.scrollTo({ top, behavior: "instant" });
  }, [current]);

  const tabOf = useCallback(
    (slug: ProjectSlug): HTMLElement | null =>
      listRef.current?.querySelector<HTMLElement>(`#rz-tab-${slug}`) ?? null,
    [],
  );

  /** Keep the active tab visible when the tab row scrolls (phones and tablets). */
  const showTab = useCallback((tab: HTMLElement) => {
    const list = listRef.current;
    if (!list || list.scrollWidth <= list.clientWidth + 1) return;
    const box = list.getBoundingClientRect();
    const rect = tab.getBoundingClientRect();
    const left = list.scrollLeft + rect.left - box.left - (box.width - rect.width) / 2;
    list.scrollTo({ left: Math.max(0, left), behavior: reduceRef.current ? "auto" : "smooth" });
  }, []);

  const activate = useCallback(
    (next: ProjectSlug, options: { dir?: number; focus?: boolean } = {}) => {
      const from = currentRef.current;
      const tab = tabOf(next);
      if (next === from) {
        if (options.focus) tab?.focus();
        return;
      }
      window.clearTimeout(swapTimer.current);
      setDir(options.dir ?? (slugs.indexOf(next) > slugs.indexOf(from) ? 1 : -1));
      setCurrent(next);
      currentRef.current = next;
      if (reduceRef.current) {
        setSwap(null);
      } else {
        setSwap({ from, to: next });
        swapTimer.current = window.setTimeout(() => setSwap(null), SETTLE_MS);
      }
      if (tab) {
        if (options.focus) tab.focus();
        showTab(tab);
      }
    },
    // `slugs` is derived from props that never change after hydration.
    [tabOf, showTab],
  );

  const stopAuto = useCallback(() => {
    if (!autoOnRef.current) return;
    autoOnRef.current = false;
    setAuto((state) => ({ ...state, on: false }));
  }, []);

  useEffect(() => {
    const section = document.getElementById("realisations");
    const stage = stageRef.current;
    if (!section || !stage) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    reduceRef.current = reduce;
    const cleanups: (() => void)[] = [];
    const listen = (
      target: EventTarget,
      type: string,
      handler: (event: Event) => void,
      options?: AddEventListenerOptions,
    ) => {
      target.addEventListener(type, handler, options);
      cleanups.push(() => target.removeEventListener(type, handler, options));
    };

    // Other sections open a project with data-rz-open="<slug>" (their href does the scrolling).
    listen(document, "click", (event) => {
      const target = event.target;
      const opener = target instanceof Element ? target.closest("[data-rz-open]") : null;
      const slug = opener?.getAttribute("data-rz-open") as ProjectSlug | null | undefined;
      if (!slug || !slugs.includes(slug)) return;
      stopAuto();
      activate(slug);
    });

    // A link to #projet-<slug> opens that project too.
    const fromHash = () => {
      const hash = window.location.hash;
      const slug = hash.startsWith("#projet-") ? (hash.slice(8) as ProjectSlug) : null;
      if (!slug || !slugs.includes(slug)) return;
      stopAuto();
      activate(slug);
      const top = stage.getBoundingClientRect().top;
      if (top < 0 || top > window.innerHeight * 0.6) listRef.current?.scrollIntoView({ block: "start" });
    };
    listen(window, "hashchange", fromHash);

    if ("IntersectionObserver" in window) {
      // Load every screen once the section is near, so a switch never shows an empty frame.
      const warm = new IntersectionObserver(
        (entries) => {
          if (!entries[0]?.isIntersecting) return;
          warm.disconnect();
          section.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach((img) => {
            img.loading = "eager";
          });
        },
        { rootMargin: WARM_MARGIN },
      );
      warm.observe(section);
      cleanups.push(() => warm.disconnect());

      if (!reduce) {
        autoOnRef.current = true;
        setAuto((state) => ({ ...state, on: true }));
        const seen = new IntersectionObserver(
          (entries) => {
            const inView = (entries[entries.length - 1]?.intersectionRatio ?? 0) >= IN_VIEW_RATIO;
            setAuto((state) => ({ ...state, inView }));
          },
          { threshold: [0, IN_VIEW_RATIO] },
        );
        seen.observe(stage);
        cleanups.push(() => seen.disconnect());
        for (const type of ["pointerdown", "click", "keydown", "touchstart"] as const) {
          listen(section, type, stopAuto, { passive: true });
        }
      }
    }

    fromHash();
    // The page was loaded on #projet-<slug>: the browser could not scroll to that panel while it was hidden
    // (the mockup's script opened it before the browser's own anchor scroll). Do that scroll once it shows.
    if (window.location.hash === `#projet-${currentRef.current}` && currentRef.current !== slugs[0]) {
      landingPanel.current = currentRef.current;
    }
    return () => {
      cleanups.forEach((cleanup) => cleanup());
      window.clearTimeout(swapTimer.current);
    };
    // Runs once: every callback it uses is stable.
  }, []);

  // The tab row carries the state of the rotation in `data-auto`: its class attribute is shared with the
  // page's reveal script (`is-in`), so the island never rewrites it.
  const autoState = auto.on ? (auto.inView && !auto.hover && !auto.focus ? "running" : "paused") : undefined;
  const stageStyle = { "--d": ".12s", ...(dir === null ? {} : { "--rz-dir": String(dir) }) } as CSSProperties;

  return (
    <Tabs className="rz-root" value={current} onValueChange={(value) => activate(value as ProjectSlug)}>
      <TabsList
        ref={listRef}
        className="rz-tabs"
        aria-label={labels.tabs}
        data-reveal
        data-auto={autoState}
        style={{ "--d": ".06s" } as CSSProperties}
        suppressHydrationWarning
        onAnimationEnd={(event) => {
          if (!autoOnRef.current || event.animationName !== "rz-fill") return;
          activate(slugs[(slugs.indexOf(currentRef.current) + 1) % slugs.length], { dir: 1 });
        }}
        onFocus={() => setAuto((state) => ({ ...state, focus: true }))}
        onBlur={() => setAuto((state) => ({ ...state, focus: false }))}
      >
        {projects.map((project) => (
          <TabsTrigger
            key={project.slug}
            value={project.slug}
            className="rz-tab"
            id={`rz-tab-${project.slug}`}
            aria-controls={`projet-${project.slug}`}
            // Radix selects on mousedown with a scripted focus(), which Chrome may paint with the keyboard focus
            // ring. Focusing first without the ring keeps a click looking like the mockup's plain button click
            // (Radix's own focus() is then a no-op).
            onMouseDown={(event) => {
              if (event.button === 0) event.currentTarget.focus({ focusVisible: false });
            }}
          >
            <Logo logo={project.tabLogo} />
            <span className="rz-tab__text">
              <span className="rz-tab__name">{project.name}</span>
              <span className="rz-tab__state">
                <i
                  className={project.state.hollow ? "rz-tab__dot rz-tab__dot--hollow" : "rz-tab__dot"}
                  aria-hidden="true"
                ></i>
                {project.state.label}
              </span>
            </span>
            <span className="rz-tab__bar" aria-hidden="true"></span>
          </TabsTrigger>
        ))}
      </TabsList>

      <div
        ref={stageRef}
        className="rz-stage"
        data-reveal
        style={stageStyle}
        suppressHydrationWarning
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setAuto((state) => ({ ...state, hover: true }));
        }}
        onPointerLeave={() => setAuto((state) => ({ ...state, hover: false }))}
      >
        {projects.map((project) => {
          const view = views[project.slug] ?? 0;
          const motion =
            swap?.from === project.slug ? " is-leaving" : swap?.to === project.slug ? " is-entering" : "";
          return (
            <TabsContent
              key={project.slug}
              value={project.slug}
              forceMount
              className={`rz-panel rz-panel--${project.slug}${motion}`}
              id={`projet-${project.slug}`}
              aria-labelledby={`rz-tab-${project.slug}`}
              data-rz-view={view}
            >
              <div className="rz-text">
                <p className="rz-id">
                  <Logo logo={project.logo} />
                  <span className="rz-kind">
                    <span>{project.kind[0]}</span>
                    <span className="rz-kind__sep" aria-hidden="true">
                      {labels.kindSeparator}
                    </span>
                    <span>{project.kind[1]}</span>
                  </span>
                </p>
                <h3 className="rz-name display">{project.name}</h3>
                <p className="rz-tag">{project.tag}</p>
                {project.desc && <p className="rz-desc">{project.desc}</p>}
                {project.leadPoints && (
                  <ul className="rz-points rz-points--lead">
                    {project.leadPoints.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                )}
                <div className="rz-more">
                  {project.figures && (
                    <dl className="rz-figs">
                      {project.figures.map((figure) => (
                        <div key={figure.label}>
                          <dt>{figure.label}</dt>
                          <dd>{figure.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {project.points && (
                    <ul className="rz-points">
                      {project.points.map((point) => (
                        <li key={point}>{point}</li>
                      ))}
                    </ul>
                  )}
                  <ul className="rz-stack" aria-label={labels.stack}>
                    {project.stack.map((item) => (
                      <li className="k-chip" key={item}>
                        {item}
                      </li>
                    ))}
                  </ul>
                  {project.link && (
                    <a className="btn rz-go" href={project.link.href} target="_blank" rel="noopener">
                      <span>{project.link.label}</span>
                      <span className="btn-disc" aria-hidden="true">
                        <svg className="ico">
                          <use href="#i-out" />
                        </svg>
                        <svg className="ico">
                          <use href="#i-out" />
                        </svg>
                      </span>
                    </a>
                  )}
                  {project.quiet && <p className="rz-quiet">{project.quiet}</p>}
                </div>
              </div>
              <div className="rz-media">
                {project.views && (
                  <ToggleGroup
                    type="single"
                    className="rz-views"
                    aria-label={project.views.label}
                    value={String(view)}
                    onValueChange={(value) => {
                      // A single-choice group may be emptied by clicking its pressed item: keep the view.
                      if (value !== "0" && value !== "1") return;
                      setViews((state) => ({ ...state, [project.slug]: Number(value) as ProjectView }));
                    }}
                  >
                    {project.views.options.map((option, index) => (
                      <ToggleGroupItem
                        key={option}
                        value={String(index)}
                        className="rz-view"
                        data-rz-set={index}
                      >
                        {option}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                )}
                <div className="rz-tilt">
                  {project.scenes.map((scene, index) => (
                    <Scene key={index} scene={scene} />
                  ))}
                </div>
                {project.caption && <p className="rz-caption">{project.caption}</p>}
              </div>
            </TabsContent>
          );
        })}
      </div>
    </Tabs>
  );
}
