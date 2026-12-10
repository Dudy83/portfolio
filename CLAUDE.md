# Portfolio (guillaume-zehren.com): instructions for coding agents

The public website of Guillaume Zehren, freelance fullstack developer: one home page (hero with a wall of real screens, projects, services, method, experience, reviews, questions, contact wizard) and a blog. It must convince clients and recruiters, and rank: every page is prerendered HTML that reads without JavaScript.

The design was validated on a mockup on 2026-12-10 (direction "Mur d'écrans"). Do not restyle anything without a new validated mockup.

## Stack (pinned, see `package.json` and `docs/adr/0001-stack.md`)
- TypeScript strict, Node.js 24 (24.22.2), pnpm 11 (11.2.2, `minimumReleaseAge` of one day).
- **Astro 7** (static output, `build.format: "file"`, no trailing slash) with `@astrojs/node` in middleware mode, `@astrojs/react`, `@astrojs/sitemap`.
- **React 19** islands only where a block is interactive, built with **shadcn/ui** components (`src/components/ui`, Radix through `radix-ui`), **react-hook-form** + **Zod 4** for the contact wizard.
- **Tailwind CSS 4** (theme and utilities only, no preflight) next to the site's own design system (`src/styles/site.css`).
- **Express 5** server (`server/index.ts`): `helmet`, `express-rate-limit`, `pino`, static files, then the Astro handler (actions).
- **Astro Actions** for the single mutation of the site (the contact request). No database: the blog is a Markdown content collection, contact requests are emailed through Resend and appended to a JSON lines file.
- Tests: **Vitest** (unit), **Playwright** (journeys). Delivery: `Dockerfile` + `docker-compose.prod.yml`.

The usual stack of Guillaume's applications (React + Vite, Express + tRPC, Prisma, Better-Auth) is kept wherever this site has the need; a content site has no accounts, no database and one mutation, so Astro replaces Vite + React Router, and an Astro Action replaces tRPC (ADR 0001).

## Ground rules
- **English in the repository**: code, identifiers, comments, docs, commit messages, file names. French is only what a visitor reads, and it lives in `src/data/*.ts` (typed modules, one per section) and `src/content/` (blog), never inline in components.
- **French copy**: accents, French punctuation (non-breaking space before `: ; ? !` and inside « »), and never the em-dash character (U+2014).
- **TypeScript strict.** No `any` without a comment that explains why.
- **CSS**: cascade layers `theme, base, components, site, sections, utilities` (see `src/styles/global.css`). The design system lives in `site.css` (layer `site`); each section has one file in `src/styles/sections/` whose rules sit inside `@layer sections { ... }`. No `<style>` blocks in components (they would be unlayered and beat everything).
- **Interactive controls** come from `src/components/ui` (shadcn/ui on Radix), styled with the site's classes. No hand-rolled tabs, accordions, radio groups or form wiring, and no native select, date picker or dialog.
- **Content stays in the HTML**: tab panels, accordion answers and wizard steps are rendered at build time (`forceMount`), JavaScript only shows and hides.
- **Images** go through `astro:assets` (`<Image>`, `<Picture>`, `getImage`) from `src/assets/`, with widths that fit the displayed size.
- **No secrets in the repository.** `.env.example` documents every variable; real values live on the server only.
- **Git**: Conventional Commits, one branch and one pull request per change, never push to `master` directly.

## Layout of the repository
| Path | Content |
|---|---|
| `src/pages/` | `index.astro` (home), `blog/index.astro` and `blog/article/[slug].astro`, `404.astro`, `robots.txt.ts` |
| `src/layouts/Base.astro` | document head (SEO, fonts), navigation, footer, icon sprite |
| `src/components/home/`, `src/components/blog/` | sections (Astro) and their islands (React) |
| `src/components/ui/` | shadcn/ui components, unstyled on purpose |
| `src/data/` | French copy and structured content of each section |
| `src/content/blog/` | articles (Markdown with frontmatter), covers in `src/assets/blog/` |
| `src/styles/` | `global.css` (layers, Tailwind theme), `site.css` (design system), `sections/*.css` |
| `src/scripts/` | small browser modules (reveals, menu, wall, rails) |
| `src/actions/`, `src/lib/contact/` | contact action, schema, mail and safety copy |
| `server/index.ts` | Express server used in production |
| `tests/` | `unit/` (Vitest), `e2e/` (Playwright) |

## Commands
| Command | Purpose |
|---|---|
| `pnpm install` | install dependencies |
| `pnpm dev` | development server on http://localhost:4321 |
| `pnpm check` | `astro check` (types of `.astro`, `.ts` and `.tsx` files) |
| `pnpm format` | Prettier (double quotes, 110 columns, Astro plugin) |
| `pnpm test` / `pnpm e2e` | Vitest / Playwright journeys against a running production server (`E2E_BASE_URL`, started with `MAIL_MODE=dry-run`) |
| `pnpm build` | type check, then static pages in `dist/client` and the server entry in `dist/server` |
| `pnpm start` | production server (`node server/index.ts`, reads `PORT`, `MAIL_MODE`, `DATA_DIR`, `RESEND_API_KEY` and the sender and recipient addresses) |
