# ADR 0001: stack of the website

Date: 2026-12-10. Status: accepted (decision of Guillaume: "the usual stack, but the site in Astro, for SEO").

## Context
The previous site was a Next.js 14 application with a PostgreSQL database (profile, projects and blog rows, contact requests) rendered on demand. The new site is a designed, mostly static showcase: one home page, a blog of Markdown articles, one contact form. It has to rank and to load fast, and it should stay close to the stack of Guillaume's applications so that the same people and agents can maintain it.

## Decision
| Need | Choice | Version |
|---|---|---|
| Language, runtime, package manager | TypeScript strict, Node.js, pnpm (`minimumReleaseAge` one day) | 6.0.3, 24.22.2, 11.2.2 |
| Pages | Astro, static output (prerendered HTML), `build.format: "file"`, no trailing slash | 7.4.14 |
| On-demand code | `@astrojs/node` in middleware mode, mounted in Express | 11.1.15 |
| Interactive blocks | React islands (`@astrojs/react`) with shadcn/ui components on Radix (`radix-ui`) | React 19.3.1, radix-ui 1.8.1 |
| Forms and validation | react-hook-form with `@hookform/resolvers`, Zod (one schema for the island and the action) | 7.93.0, 7.0.12, 4.6.7 |
| Styles | the site's own design system in cascade layers, Tailwind CSS (theme and utilities, no preflight) | 4.3.3 |
| Server | Express with helmet, express-rate-limit, pino and pino-http | 5.3.0, 8.3.0, 8.7.1, 10.4.0, 11.0.0 |
| Mutation | one Astro Action (`contact.send`) | Astro 7.4.14 |
| Email | Resend HTTP API called with `fetch` (as in CRM-Tool), one key limited to sending | |
| Images | `astro:assets` with sharp | 0.35.6 |
| Sitemap | `@astrojs/sitemap` | 3.7.7 |
| Tests | Vitest (unit), Playwright (journeys) | 5.0.5, 1.64.1 |
| Delivery | `Dockerfile` (same pinned Node image as CRM-Tool) and `docker-compose.prod.yml` | |

## What differs from the applications' stack, and why
- **Astro instead of React + Vite + React Router.** The pages are content: Astro ships them as HTML with no client router and hydrates only the interactive blocks. React, shadcn/ui and Tailwind are the same as in the applications.
- **An Astro Action instead of Express + tRPC.** The site has a single mutation. An action gives the same typed call and Zod validation without a second API layer. Express stays in front for the headers, the rate limit, the logs and the static files.
- **No database, no Prisma, no Better-Auth.** Nothing is stored except a JSON lines safety copy of the contact requests (`DATA_DIR`), and nobody signs in. The blog moved from database rows to a Markdown content collection in the repository.
- **The site's CSS is not rewritten in utilities.** The validated mockup's styles are kept as they were approved (layers `site` and `sections`); Tailwind utilities sit above them for new work.

## Consequences
- Every page is a file in `dist/client`; the server maps `/blog` to `blog.html` itself and answers unknown addresses with `404.html`.
- The Content-Security-Policy allows inline scripts and style attributes (Astro's island loader, small inlined page scripts, style variables of the sections). Moving to Astro's hashed policy is possible later; it needs the style attributes replaced first.
- Adding an English version is a matter of duplicating the data modules in `src/data/` and the pages; no component holds French text.
