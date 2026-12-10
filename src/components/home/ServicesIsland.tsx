import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  Accordion,
  AccordionContent,
  AccordionHeader,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

/** An optimised image prepared by `Services.astro` (the island cannot call `getImage()` itself). */
export interface ServiceImage {
  src: string;
  srcSet?: string;
  sizes?: string;
  width: number;
  height: number;
}

export interface ServicePanelShot {
  /** Modifier of the `.sv-shot--<key>` class: position and size of the screen in the staging. */
  key: string;
  /** Frame of the kit around the screen: browser window, phone, or bare screen zoomed on a detail. */
  frame: "window" | "phone" | "screen";
  /** Text of the address pill of a browser window. */
  address?: string;
  alt: string;
  image: ServiceImage;
}

export interface ServicePanel {
  id: string;
  number: string;
  name: string;
  text: string;
  example: {
    label: string;
    client: string;
    ariaLabel: string;
    href: string;
    /** Slug of the project the "Réalisations" section opens when the link is followed (`data-rz-open`). */
    project: string;
    logo: ServiceImage & { className: string };
  };
  shots: ServicePanelShot[];
  note?: string;
}

interface Props {
  services: ServicePanel[];
}

/** From this width the panels sit side by side (same breakpoint as services.css). */
const WIDE_LAYOUT = "(min-width: 1100px)";
/** Hovering opens a panel only with a real pointer. */
const FINE_HOVER = "(hover: hover) and (pointer: fine)";
/** Time the pointer must stay on a panel before it opens, so that crossing the row does not open them all. */
const HOVER_INTENT_MS = 70;

const FRAME_CLASS = { window: "k-win k-win--light", phone: "k-phone", screen: "k-screen" } as const;

/** Tracks a media query. The server render and the first client render answer `false`. */
function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Stacked layout: a panel folding above the one just opened must not push its header out of the screen. */
function keepInView(panel: HTMLElement): void {
  const nav = document.querySelector<HTMLElement>(".nav");
  const min = (nav ? nav.offsetHeight : 0) + 12;
  const end = Date.now() + 750;
  const tick = (): void => {
    const top = panel.getBoundingClientRect().top;
    if (top < min) window.scrollBy({ top: top - min, behavior: "instant" });
    if (Date.now() < end) window.requestAnimationFrame(tick);
  };
  tick();
}

function Shot({ shot, loading }: { shot: ServicePanelShot; loading: "lazy" | "eager" }) {
  const image = (
    <img
      loading={loading}
      decoding="async"
      sizes={shot.image.sizes}
      srcSet={shot.image.srcSet}
      src={shot.image.src}
      width={shot.image.width}
      height={shot.image.height}
      alt={shot.alt}
    />
  );
  return (
    <figure className={`${FRAME_CLASS[shot.frame]} sv-shot sv-shot--${shot.key}`}>
      {shot.frame === "window" && (
        <div className="k-win__bar">
          <span className="k-win__dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="k-win__url">{shot.address}</span>
        </div>
      )}
      {shot.frame === "screen" ? <span className="sv-crop">{image}</span> : image}
    </figure>
  );
}

/**
 * Services: one panel open at a time, on the Radix accordion.
 * Wide layout: a row of panels, where hover, focus or click opens one and the open one cannot be folded.
 * Stacked layout: the header toggles its panel.
 * Every panel body is rendered (`forceMount`): the styles hide the closed ones from `data-state`,
 * and show them all when the page runs without JavaScript.
 */
export default function ServicesIsland({ services }: Props) {
  const first = services[0]?.id ?? "";
  const [open, setOpen] = useState(first);
  const [warm, setWarm] = useState(false);
  const wide = useMediaQuery(WIDE_LAYOUT);
  const track = useRef<HTMLDivElement>(null);
  const hoverIntent = useRef(0);

  // The wide layout always keeps one panel open (the stacked one may have folded them all).
  if (wide && !open && first) setOpen(first);

  // Closed panels clip their screens, so lazy loading would only start on first opening:
  // fetch them all when the row comes near.
  useEffect(() => {
    const row = track.current;
    if (!row) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setWarm(true);
          observer.disconnect();
        }
      },
      { rootMargin: "900px 0px" },
    );
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => window.clearTimeout(hoverIntent.current), []);

  const openOnHover = (id: string): void => {
    if (!wide || !window.matchMedia(FINE_HOVER).matches) return;
    window.clearTimeout(hoverIntent.current);
    hoverIntent.current = window.setTimeout(() => setOpen(id), HOVER_INTENT_MS);
  };

  const loading = warm ? "eager" : "lazy";

  return (
    <Accordion
      ref={track}
      className="sv-track"
      type="single"
      collapsible={!wide}
      orientation={wide ? "horizontal" : "vertical"}
      value={open}
      onValueChange={setOpen}
    >
      {services.map((service, index) => {
        const tabId = `sv-tab-${index + 1}`;
        const bodyId = `sv-body-${index + 1}`;
        const { example } = service;
        return (
          <AccordionItem key={service.id} value={service.id} asChild>
            <article
              className="sv-panel"
              onFocus={() => {
                if (wide) setOpen(service.id);
              }}
              onMouseEnter={() => openOnHover(service.id)}
              onMouseLeave={() => window.clearTimeout(hoverIntent.current)}
            >
              <AccordionHeader className="sv-h">
                <AccordionTrigger
                  className="sv-tab"
                  id={tabId}
                  aria-controls={bodyId}
                  onClick={(event) => {
                    const panel = event.currentTarget.closest<HTMLElement>(".sv-panel");
                    if (!wide && open !== service.id && panel) keepInView(panel);
                  }}
                >
                  <span className="sv-num">{service.number}</span>
                  <span className="sv-name">{service.name}</span>
                  <span className="sv-plus" aria-hidden="true">
                    <svg className="ico">
                      <use href="#i-plus" />
                    </svg>
                  </span>
                </AccordionTrigger>
              </AccordionHeader>
              {/* Radix switches the transitions of its content element off while it measures it. The fold
                  and the fade of the mockup are transitions, so they stay on `.sv-body` and `.sv-body-in`,
                  inside a content element that has none. */}
              <AccordionContent forceMount className="sv-region" id={bodyId} aria-labelledby={tabId}>
                <div className="sv-body">
                  <div className="sv-body-in">
                    <div className="sv-copy">
                      <p className="sv-title display" aria-hidden="true">
                        {service.name}
                      </p>
                      <p className="sv-text">{service.text}</p>
                      <a
                        className="sv-ex"
                        href={example.href}
                        data-rz-open={example.project}
                        aria-label={example.ariaLabel}
                      >
                        <span className={example.logo.className}>
                          <img
                            loading={loading}
                            decoding="async"
                            src={example.logo.src}
                            width={example.logo.width}
                            height={example.logo.height}
                            alt=""
                          />
                        </span>
                        <span className="sv-ex-text">
                          <span className="sv-ex-label">{example.label}</span>
                          <span className="sv-ex-name">{example.client}</span>
                        </span>
                        <span className="sv-ex-go" aria-hidden="true">
                          <svg className="ico">
                            <use href="#i-arrow" />
                          </svg>
                          <svg className="ico">
                            <use href="#i-arrow" />
                          </svg>
                        </span>
                      </a>
                    </div>
                    <div className="sv-stage">
                      <div className="sv-shots">
                        {service.shots.map((shot) => (
                          <Shot key={shot.key} shot={shot} loading={loading} />
                        ))}
                      </div>
                      {service.note && <p className="sv-flag">{service.note}</p>}
                    </div>
                  </div>
                </div>
              </AccordionContent>
            </article>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}
