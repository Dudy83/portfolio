import { randomUUID } from "node:crypto";

import { buildContactMessage, sendWithMailjet } from "@/lib/contact/mail";
import type { ContactRequest } from "@/lib/contact/schema";
import { appendContactEvent, type ContactEvent, type StoredRequest } from "@/lib/contact/store";

export type MailMode = "live" | "dry-run";

export interface ContactConfig {
  mode: MailMode;
  dataDir: string;
  mailjet: {
    apiKey?: string | undefined;
    apiSecret?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
  };
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  newId?: () => string;
  /** Receives only an id and a status: never the visitor's message or contact details. */
  log?: (entry: { id: string; status: string }) => void;
}

export type ContactFailure = "config" | "provider" | "timeout" | "store";

export type ContactResult =
  { ok: true; id: string | null } | { ok: false; id: string; reason: ContactFailure };

function defaultLog(entry: { id: string; status: string }): void {
  console.info(JSON.stringify({ event: "contact", ...entry }));
}

/**
 * Handles one validated contact request: a filled honeypot is answered with a success and nothing else;
 * otherwise the request is kept in the safety copy, then sent through Mailjet (`live`) or not (`dry-run`).
 */
export async function handleContact(input: ContactRequest, config: ContactConfig): Promise<ContactResult> {
  const log = config.log ?? defaultLog;
  const now = config.now ?? (() => new Date());
  const id = (config.newId ?? randomUUID)();

  if (input.website && input.website.trim() !== "") {
    log({ id, status: "trap" });
    return { ok: true, id: null };
  }

  const { website: _trap, ...rest } = input;
  const request: StoredRequest = rest;
  const receivedAt = now();

  const record = async (event: ContactEvent): Promise<boolean> => {
    try {
      await appendContactEvent(config.dataDir, event);
      return true;
    } catch {
      log({ id, status: `store-error:${event.type}` });
      return false;
    }
  };

  const stored = await record({ type: "request", id, at: receivedAt.toISOString(), request });

  if (config.mode === "dry-run") {
    if (!stored) {
      return { ok: false, id, reason: "store" };
    }
    await record({ type: "outcome", id, at: now().toISOString(), outcome: "dry-run" });
    log({ id, status: "dry-run" });
    return { ok: true, id };
  }

  const { apiKey, apiSecret, from, to } = config.mailjet;
  if (!apiKey || !apiSecret || !from || !to) {
    await record({
      type: "outcome",
      id,
      at: now().toISOString(),
      outcome: "failed",
      providerStatus: "missing-config",
    });
    log({ id, status: "failed:missing-config" });
    return { ok: false, id, reason: "config" };
  }

  const message = buildContactMessage(request, id, receivedAt);
  const sent = await sendWithMailjet(message, id, {
    apiKey,
    apiSecret,
    from,
    to,
    ...(config.timeoutMs !== undefined && { timeoutMs: config.timeoutMs }),
    ...(config.fetchImpl && { fetchImpl: config.fetchImpl }),
  });

  if (sent.ok) {
    await record({
      type: "outcome",
      id,
      at: now().toISOString(),
      outcome: "delivered",
      providerStatus: sent.status,
    });
    log({ id, status: "delivered" });
    return { ok: true, id };
  }

  await record({
    type: "outcome",
    id,
    at: now().toISOString(),
    outcome: "failed",
    providerStatus: sent.status,
  });
  log({ id, status: `failed:${sent.status}` });
  return { ok: false, id, reason: sent.status === "timeout" ? "timeout" : "provider" };
}
