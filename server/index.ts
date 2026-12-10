// Production server: security headers, prerendered pages with clean addresses, static assets,
// then the Astro handler (actions). Runs as plain TypeScript on Node.js 24 (`node server/index.ts`).
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import express, { type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { pino } from "pino";
import { pinoHttp } from "pino-http";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const clientDir = path.join(root, "dist", "client");
const serverEntry = path.join(root, "dist", "server", "entry.mjs");

const port = Number(process.env.PORT ?? 3000);
const canonicalHost = process.env.CANONICAL_HOST ?? "";
const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });

if (!existsSync(clientDir) || !existsSync(serverEntry)) {
  logger.fatal("dist/ is missing: run `pnpm build` first");
  process.exit(1);
}

const HOUR = 3600;
const CACHE = {
  page: "public, max-age=0, must-revalidate",
  asset: `public, max-age=${24 * HOUR}`,
  hashed: `public, max-age=${365 * 24 * HOUR}, immutable`,
} as const;

/** Prerendered pages by address: `/` for index.html, `/blog` for blog.html, and so on. */
function listPages(): Map<string, string> {
  const pages = new Map<string, string>();
  for (const entry of readdirSync(clientDir, { recursive: true, encoding: "utf8" })) {
    if (!entry.endsWith(".html")) continue;
    const route = `/${entry.split(path.sep).join("/")}`.replace(/\.html$/, "").replace(/\/index$/, "") || "/";
    pages.set(route, path.join(clientDir, entry));
  }
  return pages;
}

const pages = listPages();
const notFoundPage = pages.get("/404");
pages.delete("/404");

const { handler: astroHandler } = (await import(serverEntry)) as { handler: RequestHandler };

const app = express();
app.disable("x-powered-by");
// One reverse proxy (nginx) sits in front: trust its X-Forwarded-* headers, and only its.
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    autoLogging: { ignore: (req) => req.url === "/healthz" },
    // No headers, no addresses, no bodies in the logs.
    serializers: {
      req: (req: { method: string; url: string }) => ({ method: req.method, url: req.url }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
  }),
);

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        // Astro inlines its island loader and small page scripts, and the sections use style attributes.
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    // Only this host: other hosts of the domain are not ours to commit to HTTPS.
    strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: false },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    xFrameOptions: { action: "deny" },
  }),
);

app.get("/healthz", (_req, res) => {
  res.type("text/plain").send("ok");
});

// One address per page: the `www.` host answers with a permanent redirect to the canonical one.
if (canonicalHost) {
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.hostname === `www.${canonicalHost}`) {
      res.redirect(301, `https://${canonicalHost}${req.originalUrl}`);
      return;
    }
    next();
  });
}

function sendNotFound(res: Response): void {
  res.status(404).setHeader("Cache-Control", CACHE.page);
  if (notFoundPage) {
    res.sendFile(notFoundPage);
    return;
  }
  res.type("text/plain").send("Not found");
}

// Prerendered pages, without `.html` and without a trailing slash. The file names themselves
// (`/blog.html`, `/index.html`) redirect to the public address, so each page has one address.
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    next();
    return;
  }
  const query = req.originalUrl.slice(req.path.length);
  if (req.path.endsWith(".html")) {
    const route = req.path.replace(/\.html$/, "").replace(/\/index$/, "") || "/";
    if (pages.has(route)) res.redirect(308, `${route}${query}`);
    else sendNotFound(res);
    return;
  }
  const route = req.path.length > 1 ? req.path.replace(/\/+$/, "") : req.path;
  const file = pages.get(route);
  if (!file) {
    next();
    return;
  }
  if (route !== req.path) {
    res.redirect(308, `${route}${query}`);
    return;
  }
  res.setHeader("Cache-Control", CACHE.page);
  res.sendFile(file);
});

app.use(
  express.static(clientDir, {
    index: false,
    redirect: false,
    setHeaders(res, filePath) {
      const hashed = filePath.includes(`${path.sep}_astro${path.sep}`);
      res.setHeader(
        "Cache-Control",
        hashed ? CACHE.hashed : filePath.endsWith(".html") ? CACHE.page : CACHE.asset,
      );
    },
  }),
);

// Actions (the contact request): a handful per visitor is plenty.
app.use(
  "/_actions",
  rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 8,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      type: "AstroActionError",
      code: "TOO_MANY_REQUESTS",
      status: 429,
      message: "Too many requests",
    },
  }),
);

app.use(astroHandler);

app.use((_req: Request, res: Response) => {
  sendNotFound(res);
});

app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
  req.log.error({ err: error }, "request failed");
  if (res.headersSent) return;
  res.status(500).type("text/plain").send("Internal error");
});

const server = app.listen(port, () => {
  logger.info({ port, pages: pages.size }, "portfolio server listening");
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    logger.info({ signal }, "shutting down");
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
