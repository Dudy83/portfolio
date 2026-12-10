# Portfolio of Guillaume Zehren

Source of [guillaume-zehren.com](https://guillaume-zehren.com): a home page (hero with a wall of real screens, projects, services, method, experience, reviews, questions, contact wizard) and a blog.

Astro 7 (prerendered HTML), React 19 islands with shadcn/ui, Tailwind CSS 4, an Express 5 server and one Astro Action for the contact form. The stack and the reasons behind it are in [`docs/adr/0001-stack.md`](docs/adr/0001-stack.md); the rules for working in this repository are in [`CLAUDE.md`](CLAUDE.md).

## Develop
Requirements: Node.js 24 (see `.nvmrc`) and pnpm 11 (`corepack enable`).

```bash
pnpm install
pnpm dev          # http://localhost:4321
pnpm check        # types
pnpm test         # unit tests (Vitest)
pnpm format       # Prettier
```

The contact form runs in `dry-run` mode by default: the request is validated and written to `data/contact-requests.jsonl`, no email leaves.

## Build and run
```bash
pnpm build        # dist/client (pages, assets) and dist/server (Astro entry)
pnpm start        # node server/index.ts, on PORT (3000 by default)
pnpm e2e          # Playwright journeys against the running production server (E2E_BASE_URL)
```

## Configuration
Every variable is documented in [`.env.example`](.env.example).

| Variable | Purpose |
|---|---|
| `MAIL_MODE` | `live` sends the contact requests through Resend, `dry-run` only records them |
| `RESEND_API_KEY` | Resend API key, limited to sending (server only) |
| `CONTACT_FROM_EMAIL`, `CONTACT_TO_EMAIL` | sender on a domain verified at Resend, and receiving mailbox |
| `DATA_DIR` | folder of the safety copy of the requests (`contact-requests.jsonl`) |
| `CANONICAL_HOST` | bare host of the site; `www.` is redirected to it |
| `PORT`, `LOG_LEVEL` | listening port and pino level |

## Deploy
The site runs as one container behind the host's nginx (`docker-compose.prod.yml`).

```bash
docker build -t portfolio:2.0.0 .
# on the server, in the stack's folder, with .env filled in (PORTFOLIO_VERSION, Resend key, sender and recipient):
mkdir -p data && chown 1000:1000 data
docker compose -f docker-compose.prod.yml up -d
curl -fsS http://127.0.0.1:3010/healthz
```

nginx proxies `guillaume-zehren.com` and `www.guillaume-zehren.com` to `127.0.0.1:3010` and passes `Host`, `X-Forwarded-For` and `X-Forwarded-Proto`.

## Content
- **Blog**: one Markdown file per article in `src/content/blog/` (frontmatter `title`, `summary`, `cover`, `author`, `publishedAt`), covers in `src/assets/blog/`. The file name is the address: `/blog/article/<file name>`.
- **Home page**: the French copy of each section is a typed module in `src/data/`.
- **Images**: `src/assets/`, served through `astro:assets` in the sizes each block needs.

The previous site (Next.js 14) is kept on the branch `legacy-next14` and the tag `v1-next14`.
