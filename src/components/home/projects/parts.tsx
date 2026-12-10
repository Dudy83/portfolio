import type { ProjectView } from "@/data/projects";

/** An optimised image prepared by `Projects.astro` (the island cannot call `getImage()` itself). */
export interface ProjectImage {
  src: string;
  srcSet?: string;
  sizes?: string;
  width: number;
  height: number;
  alt: string;
}

/** A logo tile: the image and the classes of its tile (`k-logo rz-logo ...`). */
export interface ProjectLogoImage extends ProjectImage {
  className: string;
}

export type StageFrame =
  | {
      frame: "window";
      stage: string;
      light?: boolean;
      decorative?: boolean;
      address: string | [string, string];
      screen: ProjectImage | [ProjectImage, ProjectImage];
    }
  | { frame: "phone" | "screen"; stage: string; screen: ProjectImage };

export interface StageSite {
  href: string;
  address: string;
  name: string;
  screen: ProjectImage;
  logo: ProjectLogoImage;
}

export type StageScene =
  | { kind: "frames"; view?: ProjectView; frames: StageFrame[] }
  | { kind: "sites"; view?: ProjectView; label: string; sites: StageSite[] };

/** Every image of the section is below the first screen; the island turns them eager when it comes near. */
export function Img({ image, view }: { image: ProjectImage; view?: ProjectView }) {
  return (
    <img
      data-rz-v={view}
      src={image.src}
      srcSet={image.srcSet}
      sizes={image.sizes}
      width={image.width}
      height={image.height}
      loading="lazy"
      decoding="async"
      alt={image.alt}
    />
  );
}

export function Logo({ logo }: { logo: ProjectLogoImage }) {
  return (
    <span className={logo.className}>
      <Img image={logo} />
    </span>
  );
}

/** Text that changes with the view: both versions are stacked and cross-fade (`.rz-fade`). */
function Fade({ texts }: { texts: [string, string] }) {
  return (
    <span className="rz-fade">
      <span data-rz-v="0">{texts[0]}</span>
      <span data-rz-v="1">{texts[1]}</span>
    </span>
  );
}

function WindowBar({ address, hidden }: { address: string | [string, string]; hidden: boolean }) {
  return (
    <div className="k-win__bar" aria-hidden={hidden || undefined}>
      <span className="k-win__dots">
        <i></i>
        <i></i>
        <i></i>
      </span>
      <span className="k-win__url">{typeof address === "string" ? address : <Fade texts={address} />}</span>
    </div>
  );
}

function Frame({ frame }: { frame: StageFrame }) {
  if (frame.frame === "window") {
    const className = ["k-win", frame.light && "k-win--light", "rz-item rz-win", frame.stage].filter(Boolean);
    const { screen } = frame;
    return (
      <figure className={className.join(" ")} aria-hidden={frame.decorative || undefined}>
        {/* A decorative window is already hidden as a whole: its bar needs no attribute of its own. */}
        <WindowBar address={frame.address} hidden={!frame.decorative} />
        {Array.isArray(screen) ? (
          <div className="rz-fade">
            <Img image={screen[0]} view={0} />
            <Img image={screen[1]} view={1} />
          </div>
        ) : (
          <Img image={screen} />
        )}
      </figure>
    );
  }
  const kit = frame.frame === "phone" ? "k-phone rz-item rz-tel" : "k-screen rz-item";
  return (
    <figure className={`${kit} ${frame.stage}`}>
      <Img image={frame.screen} />
    </figure>
  );
}

export function Scene({ scene }: { scene: StageScene }) {
  if (scene.kind === "frames") {
    return (
      <div className="rz-scene" data-rz-v={scene.view}>
        {scene.frames.map((frame) => (
          <Frame key={frame.stage} frame={frame} />
        ))}
      </div>
    );
  }
  return (
    <ul className="rz-scene rz-sites" data-rz-v={scene.view} aria-label={scene.label}>
      {scene.sites.map((site) => (
        <li className="rz-item rz-site" key={site.href}>
          <a href={site.href} target="_blank" rel="noopener">
            <span className="k-win k-win--light rz-site__win">
              <span className="k-win__bar" aria-hidden="true">
                <span className="k-win__dots">
                  <i></i>
                  <i></i>
                  <i></i>
                </span>
                <span className="k-win__url">{site.address}</span>
              </span>
              <Img image={site.screen} />
            </span>
            <span className="rz-site__cap">
              <Logo logo={site.logo} />
              <span className="rz-site__name">{site.name}</span>
              <svg className="ico" aria-hidden="true">
                <use href="#i-out" />
              </svg>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
