import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

import type { ContactRequest } from "@/lib/contact/schema";

/** Safety copy of the contact requests: one JSON object per line, never rewritten. */
export const CONTACT_FILE = "contact-requests.jsonl";

/** Fields of a request kept in the safety copy (the honeypot is left out). */
export type StoredRequest = Omit<ContactRequest, "website">;

export type DeliveryOutcome = "delivered" | "failed" | "dry-run";

export type ContactEvent =
  | { type: "request"; id: string; at: string; request: StoredRequest }
  | { type: "outcome"; id: string; at: string; outcome: DeliveryOutcome; providerStatus?: number | string };

/** Path of the safety copy inside a data folder. */
export function contactFilePath(dataDir: string): string {
  return path.resolve(dataDir, CONTACT_FILE);
}

/** Appends one event to `<dataDir>/contact-requests.jsonl`, creating the folder when needed. */
export async function appendContactEvent(dataDir: string, event: ContactEvent): Promise<void> {
  const file = contactFilePath(dataDir);
  await mkdir(path.dirname(file), { recursive: true });
  await appendFile(file, `${JSON.stringify(event)}\n`, { encoding: "utf8", mode: 0o600 });
}
