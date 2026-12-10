import { budgetChoices, contactEmailCopy as copy, topicChoices } from "@/data/contact";
import type { StoredRequest } from "@/lib/contact/store";

export const RESEND_SEND_URL = "https://api.resend.com/emails";
export const DEFAULT_MAIL_TIMEOUT_MS = 10_000;

export interface ContactMessage {
  subject: string;
  text: string;
  html: string;
  replyTo: { email: string; name: string };
}

export interface MailConfig {
  apiKey: string;
  /** Sender on a domain verified at Resend, as an address or as `Name <address>`. */
  from: string;
  to: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  endpoint?: string;
}

export type SendResult =
  { ok: true; status: number } | { ok: false; status: number | "timeout" | "network" | "rejected" };

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escapes a value for an HTML text node or a quoted attribute. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

function topicLabel(value: string): string {
  return topicChoices.find((choice) => choice.value === value)?.title ?? value;
}

function budgetLabel(value: string | undefined): string {
  if (!value) {
    return copy.notGiven;
  }
  return budgetChoices.find((choice) => choice.value === value)?.label ?? value;
}

/** Builds the email that carries a request: readable text, escaped HTML, reply-to the visitor. */
export function buildContactMessage(request: StoredRequest, id: string, receivedAt: Date): ContactMessage {
  const topic = topicLabel(request.topic);
  const rows: Array<[string, string]> = [
    [copy.labels.topic, topic],
    [copy.labels.budget, budgetLabel(request.budget)],
    [copy.labels.name, request.name],
    [copy.labels.email, request.email],
    [copy.labels.company, request.company ?? copy.notGiven],
    [copy.labels.receivedAt, receivedAt.toISOString()],
    [copy.labels.reference, id],
  ];

  const text = [
    copy.intro,
    "",
    ...rows.map(([label, value]) => `${label} : ${value}`),
    "",
    `${copy.labels.message} :`,
    request.message,
    "",
    copy.replyHint,
  ].join("\n");

  const cell = "padding:6px 16px 6px 0;vertical-align:top";
  const html = [
    `<p>${escapeHtml(copy.intro)}</p>`,
    '<table role="presentation" style="border-collapse:collapse">',
    ...rows.map(
      ([label, value]) =>
        `<tr><th align="left" style="${cell};color:#5f6168">${escapeHtml(label)}</th>` +
        `<td style="${cell}">${escapeHtml(value)}</td></tr>`,
    ),
    "</table>",
    `<h2 style="font-size:16px;margin:24px 0 8px">${escapeHtml(copy.labels.message)}</h2>`,
    `<p style="white-space:pre-wrap;margin:0">${escapeHtml(request.message)}</p>`,
    `<p style="margin-top:24px;color:#5f6168">${escapeHtml(copy.replyHint)}</p>`,
  ].join("\n");

  return {
    subject: copy.subject(topic, request.name),
    text,
    html,
    replyTo: { email: request.email, name: request.name },
  };
}

/** Sends one message through the Resend API (bearer key, JSON body, one idempotency key per request). */
export async function sendWithResend(
  message: ContactMessage,
  id: string,
  config: MailConfig,
): Promise<SendResult> {
  const fetchImpl = config.fetchImpl ?? fetch;
  const body = {
    from: config.from,
    to: [config.to],
    reply_to: message.replyTo.email,
    subject: message.subject,
    text: message.text,
    html: message.html,
  };

  let response: Response;
  try {
    response = await fetchImpl(config.endpoint ?? RESEND_SEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        // A retry of the same request never sends a second email.
        "Idempotency-Key": `contact-${id}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs ?? DEFAULT_MAIL_TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return { ok: false, status: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" };
  }

  if (!response.ok) {
    return { ok: false, status: response.status };
  }
  // An accepted email comes back with its id: without one, treat the answer as a refusal.
  const payload: unknown = await response.json().catch(() => null);
  const accepted =
    payload !== null &&
    typeof payload === "object" &&
    "id" in payload &&
    typeof (payload as { id: unknown }).id === "string";
  return accepted ? { ok: true, status: response.status } : { ok: false, status: "rejected" };
}
