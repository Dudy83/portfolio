import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { validationMessages } from "@/data/contact";
import { handleContact, type ContactConfig } from "@/lib/contact/handle";
import { buildContactMessage, escapeHtml, MAILJET_SEND_URL } from "@/lib/contact/mail";
import { CONTACT_LIMITS, contactSchema, type ContactRequest } from "@/lib/contact/schema";
import { appendContactEvent, CONTACT_FILE, type ContactEvent } from "@/lib/contact/store";

const valid = {
  topic: "site",
  message: "Refonte du site avec réservation en ligne.",
  budget: "",
  name: "Test Portage",
  email: "test@example.com",
  company: "",
  website: "",
};

function parse(values: Record<string, unknown>): ContactRequest {
  return contactSchema.parse(values);
}

function issues(values: Record<string, unknown>): Record<string, string> {
  const result = contactSchema.safeParse(values);
  if (result.success) {
    return {};
  }
  return Object.fromEntries(result.error.issues.map((issue) => [String(issue.path[0]), issue.message]));
}

async function readEvents(dir: string): Promise<ContactEvent[]> {
  const raw = await readFile(path.join(dir, CONTACT_FILE), "utf8");
  return raw
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as ContactEvent);
}

describe("contact schema", () => {
  it("accepts a complete request, trims it and drops the empty optional answers", () => {
    const data = parse({
      ...valid,
      name: "  Test Portage  ",
      company: "  Acme ",
      email: " test@example.com ",
    });
    expect(data).toEqual({
      topic: "site",
      message: valid.message,
      budget: undefined,
      name: "Test Portage",
      email: "test@example.com",
      company: "Acme",
      website: "",
    });
  });

  it("keeps a budget chosen from the list", () => {
    expect(parse({ ...valid, budget: "5000-15000" }).budget).toBe("5000-15000");
  });

  it("gives the mockup's message for each missing answer", () => {
    expect(issues({})).toEqual({
      topic: validationMessages.topic,
      message: validationMessages.message,
      name: validationMessages.name,
      email: validationMessages.email,
    });
  });

  it("rejects an unknown topic or budget", () => {
    expect(issues({ ...valid, topic: "other" })).toEqual({ topic: validationMessages.topic });
    expect(issues({ ...valid, budget: "1-million" })).toEqual({ budget: validationMessages.budget });
  });

  it("applies the length limits", () => {
    expect(issues({ ...valid, message: `  ${"a".repeat(CONTACT_LIMITS.messageMin - 1)}  ` })).toEqual({
      message: validationMessages.message,
    });
    expect(issues({ ...valid, message: "a".repeat(CONTACT_LIMITS.messageMin) })).toEqual({});
    expect(issues({ ...valid, message: "a".repeat(CONTACT_LIMITS.messageMax + 1) })).toEqual({
      message: validationMessages.messageTooLong,
    });
    expect(issues({ ...valid, name: " a " })).toEqual({ name: validationMessages.name });
    expect(issues({ ...valid, name: "a".repeat(CONTACT_LIMITS.nameMax + 1) })).toEqual({
      name: validationMessages.nameTooLong,
    });
    expect(issues({ ...valid, company: "a".repeat(CONTACT_LIMITS.companyMax + 1) })).toEqual({
      company: validationMessages.company,
    });
    expect(issues({ ...valid, website: "a".repeat(CONTACT_LIMITS.trapMax + 1) })).toHaveProperty("website");
  });

  it("checks the email like the mockup", () => {
    for (const email of ["test@", "test@example", "test@example.c", "te st@example.com", "@example.com"]) {
      expect(issues({ ...valid, email })).toEqual({ email: validationMessages.email });
    }
    expect(issues({ ...valid, email: "prénom@société.fr" })).toEqual({});
  });
});

describe("contact message", () => {
  const request = parse({
    ...valid,
    budget: "moins-5000",
    name: 'Test <b>"Portage"</b>',
    company: "R&D & Co",
    message: "Bonjour <script>alert('x')</script>\nDeuxième ligne",
  });
  const message = buildContactMessage(request, "id-123", new Date("2026-12-10T12:00:00Z"));

  it("puts the topic and the visitor's name in the subject", () => {
    expect(message.subject).toBe('Demande de contact : Site qui convertit · Test <b>"Portage"</b>');
  });

  it("replies to the visitor", () => {
    expect(message.replyTo).toEqual({ email: "test@example.com", name: 'Test <b>"Portage"</b>' });
  });

  it("escapes every field in the HTML part", () => {
    expect(message.html).not.toContain("<script>");
    expect(message.html).not.toContain("<b>");
    expect(message.html).toContain("&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;");
    expect(message.html).toContain("Test &lt;b&gt;&quot;Portage&quot;&lt;/b&gt;");
    expect(message.html).toContain("R&amp;D &amp; Co");
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });

  it("keeps a readable text part with every field", () => {
    expect(message.text).toContain("Type de projet : Site qui convertit");
    expect(message.text).toContain("Budget : Moins de 5 000 €");
    expect(message.text).toContain("Entreprise : R&D & Co");
    expect(message.text).toContain("Référence : id-123");
    expect(message.text).toContain("Deuxième ligne");
  });

  it("says when the budget or the company was not given", () => {
    const bare = buildContactMessage(parse(valid), "id", new Date());
    expect(bare.text).toContain("Budget : Non précisé");
    expect(bare.text).toContain("Entreprise : Non précisé");
  });
});

describe("contact store and handler", () => {
  let dir = "";

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "contact-test-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const liveConfig = (fetchImpl: typeof fetch, extra: Partial<ContactConfig> = {}): ContactConfig => ({
    mode: "live",
    dataDir: path.join(dir, "nested", "data"),
    mailjet: { apiKey: "key", apiSecret: "secret", from: "from@example.com", to: "to@example.com" },
    fetchImpl,
    newId: () => "req-1",
    now: () => new Date("2026-12-10T12:00:00Z"),
    log: () => undefined,
    ...extra,
  });

  it("appends one JSON line per event and creates the folder", async () => {
    const target = path.join(dir, "a", "b");
    await appendContactEvent(target, { type: "outcome", id: "1", at: "t", outcome: "dry-run" });
    await appendContactEvent(target, {
      type: "outcome",
      id: "2",
      at: "t",
      outcome: "failed",
      providerStatus: 500,
    });
    const events = await readEvents(target);
    expect(events.map((event) => event.id)).toEqual(["1", "2"]);
  });

  it("dry-run: stores the request and its outcome, sends nothing", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const logs: Array<{ id: string; status: string }> = [];
    const result = await handleContact(parse(valid), {
      ...liveConfig(fetchImpl),
      mode: "dry-run",
      dataDir: dir,
      log: (entry) => logs.push(entry),
    });
    expect(result).toEqual({ ok: true, id: "req-1" });
    expect(fetchImpl).not.toHaveBeenCalled();
    const events = await readEvents(dir);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ type: "request", id: "req-1", request: { name: "Test Portage" } });
    expect(events[0]).not.toHaveProperty("request.website");
    expect(events[1]).toMatchObject({ type: "outcome", id: "req-1", outcome: "dry-run" });
    // Logs carry an id and a status only.
    expect(JSON.stringify(logs)).not.toContain("Test Portage");
    expect(JSON.stringify(logs)).not.toContain("test@example.com");
  });

  it("live: sends through Mailjet and records the delivery", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({ Messages: [{ Status: "success" }] }, { status: 200 }),
    );
    const result = await handleContact(parse(valid), liveConfig(fetchImpl));
    expect(result).toEqual({ ok: true, id: "req-1" });

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(MAILJET_SEND_URL);
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Basic ${Buffer.from("key:secret").toString("base64")}`);
    const body = JSON.parse(String(init?.body)) as { Messages: Array<Record<string, unknown>> };
    expect(body.Messages[0]).toMatchObject({
      From: { Email: "from@example.com" },
      To: [{ Email: "to@example.com" }],
      ReplyTo: { Email: "test@example.com", Name: "Test Portage" },
      CustomID: "req-1",
    });

    const events = await readEvents(path.join(dir, "nested", "data"));
    expect(events.map((event) => event.type)).toEqual(["request", "outcome"]);
    expect(events[1]).toMatchObject({ outcome: "delivered", providerStatus: 200 });
  });

  it("live: answers an error and records the provider's status when Mailjet refuses", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}", { status: 401 }));
    const result = await handleContact(parse(valid), liveConfig(fetchImpl));
    expect(result).toEqual({ ok: false, id: "req-1", reason: "provider" });
    const events = await readEvents(path.join(dir, "nested", "data"));
    expect(events[1]).toMatchObject({ outcome: "failed", providerStatus: 401 });
  });

  it("live: a 200 whose message is not a success is a failure", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ Messages: [{ Status: "error" }] }));
    const result = await handleContact(parse(valid), liveConfig(fetchImpl));
    expect(result).toMatchObject({ ok: false, reason: "provider" });
  });

  it("live: answers an error when Mailjet does not answer in time", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    const result = await handleContact(parse(valid), liveConfig(fetchImpl, { timeoutMs: 20 }));
    expect(result).toEqual({ ok: false, id: "req-1", reason: "timeout" });
    const events = await readEvents(path.join(dir, "nested", "data"));
    expect(events[1]).toMatchObject({ outcome: "failed", providerStatus: "timeout" });
  });

  it("live: answers an error when a Mailjet variable is missing, after keeping the request", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const config = liveConfig(fetchImpl);
    const result = await handleContact(parse(valid), {
      ...config,
      mailjet: { ...config.mailjet, apiSecret: undefined },
    });
    expect(result).toEqual({ ok: false, id: "req-1", reason: "config" });
    expect(fetchImpl).not.toHaveBeenCalled();
    const events = await readEvents(path.join(dir, "nested", "data"));
    expect(events[0]).toMatchObject({ type: "request" });
    expect(events[1]).toMatchObject({ outcome: "failed", providerStatus: "missing-config" });
  });

  it("a filled honeypot is answered with a success and nothing else", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const result = await handleContact(
      parse({ ...valid, website: "https://spam.example" }),
      liveConfig(fetchImpl),
    );
    expect(result).toEqual({ ok: true, id: null });
    expect(fetchImpl).not.toHaveBeenCalled();
    await expect(readFile(path.join(dir, "nested", "data", CONTACT_FILE), "utf8")).rejects.toThrow();
  });
});
