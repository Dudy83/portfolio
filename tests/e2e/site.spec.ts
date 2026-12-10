import { expect, test, type Locator, type Page } from "@playwright/test";

const SECTIONS = ["realisations", "services", "methode", "experience", "avis", "questions", "contact"];

/**
 * Bring a section's control into view and wait until the section's island is hydrated:
 * islands hydrate when their content becomes visible, a click before that does nothing.
 */
async function ready(page: Page, section: string, target?: Locator): Promise<void> {
  // An instant scroll: the page scrolls smoothly by default, and a running smooth scroll would win.
  await (target ?? page.locator(section)).evaluate((node) =>
    node.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  await expect(page.locator(`${section} astro-island[ssr]`)).toHaveCount(0);
}

test.describe("home page", () => {
  test("renders every section without a script error", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("sur mesure");
    for (const id of SECTIONS) {
      await page.locator(`#${id}`).scrollIntoViewIfNeeded();
      await expect(page.locator(`#${id}`)).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test("shows a project from its tab", async ({ page }) => {
    await page.goto("/");
    const tab = page.getByRole("tab", { name: /SBM Studios/ });
    await ready(page, "#realisations", tab);
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel", { name: /SBM Studios/ })).toBeVisible();
  });

  test("opens a project from another section", async ({ page }) => {
    await page.goto("/");
    await ready(page, "#realisations", page.getByRole("tab", { name: /Petra/ }));
    const link = page.locator('#experience [data-rz-open="petra"]').first();
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(page.getByRole("tab", { name: /Petra/ })).toHaveAttribute("aria-selected", "true");
  });

  test("opens a service", async ({ page }) => {
    await page.goto("/");
    const service = page.locator("#services").getByRole("button", { name: /Sites qui convertissent/ });
    await ready(page, "#services", service);
    await service.click();
    await expect(service).toHaveAttribute("aria-expanded", "true");
  });

  test("answers a question", async ({ page }) => {
    await page.goto("/");
    const question = page.locator("#questions").getByRole("button", { name: /À qui appartient le code/ });
    await ready(page, "#questions", question);
    await question.click();
    await expect(question).toHaveAttribute("aria-expanded", "true");
  });

  test("refuses a step left empty", async ({ page }) => {
    await page.goto("/");
    const contact = page.locator("#contact");
    const next = contact.locator(".ct-step.is-current").getByRole("button", { name: "Continuer" });
    await ready(page, "#contact", next);
    await next.click();
    await expect(contact.getByText("Choisissez un type de projet.")).toBeVisible();
  });

  // The server under test runs with MAIL_MODE=dry-run: the request is recorded, no email leaves.
  test("sends a contact request through the three steps", async ({ page }) => {
    await page.goto("/");
    const contact = page.locator("#contact");
    const current = contact.locator(".ct-step.is-current");
    await ready(page, "#contact", current.getByRole("button", { name: "Continuer" }));

    await contact.getByRole("radio", { name: /Site qui convertit/ }).click();
    await current.getByRole("button", { name: "Continuer" }).click();
    await expect(contact.locator('[data-ct-step="2"]')).toBeVisible();
    // Two steps are on screen while one slides out: wait for the transition to end.
    await expect(current).toHaveCount(1);

    await contact
      .getByLabel(/Votre projet en quelques lignes/)
      .fill("Test automatique du formulaire, merci de ne pas répondre.");
    await current.getByRole("button", { name: "Continuer" }).click();
    await expect(contact.locator('[data-ct-step="3"]')).toBeVisible();
    await expect(current).toHaveCount(1);

    await contact.getByLabel(/^Nom/).fill("Test Automatique");
    await contact.getByLabel(/^Email/).fill("test@example.com");
    await contact.getByRole("button", { name: "Envoyer ma demande" }).click();
    await expect(contact.getByText("Bien reçu.")).toBeVisible();
  });
});

test.describe("blog", () => {
  test("lists the articles and opens one", async ({ page }) => {
    await page.goto("/blog");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Blog");
    const links = page.locator('main a[href^="/blog/article/"]');
    expect(await links.count()).toBeGreaterThanOrEqual(15);
    await links.first().click();
    await expect(page).toHaveURL(/\/blog\/article\/[a-z0-9-]+$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator('script[type="application/ld+json"]').first()).toBeAttached();
  });
});

test.describe("server", () => {
  test("answers an unknown address with the 404 page", async ({ request }) => {
    const response = await request.get("/adresse-inconnue");
    expect(response.status()).toBe(404);
    expect(await response.text()).toContain("Cette page n’existe pas.");
  });

  test("serves robots.txt and a sitemap without private pages", async ({ request }) => {
    const robots = await request.get("/robots.txt");
    expect(robots.ok()).toBeTruthy();
    expect(await robots.text()).toContain("Sitemap: https://guillaume-zehren.com/sitemap-index.xml");
    const sitemap = await (await request.get("/sitemap-0.xml")).text();
    expect(sitemap).toContain("https://guillaume-zehren.com/blog/article/");
    expect(sitemap).not.toContain("/dev/");
    expect(sitemap).not.toContain("/404");
  });

  test("keeps one address per page and sets the security headers", async ({ request }) => {
    const slash = await request.get("/blog/", { maxRedirects: 0 });
    expect(slash.status()).toBe(308);
    expect(slash.headers()["location"]).toBe("/blog");
    const file = await request.get("/blog.html", { maxRedirects: 0 });
    expect(file.status()).toBe(308);
    expect(file.headers()["location"]).toBe("/blog");
    const home = await request.get("/");
    expect(home.headers()["content-security-policy"]).toContain("default-src 'self'");
    expect(home.headers()["x-content-type-options"]).toBe("nosniff");
    expect(await home.text()).toContain('<link rel="canonical" href="https://guillaume-zehren.com/"');
  });
});
