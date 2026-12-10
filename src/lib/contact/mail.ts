import { budgetChoices, contactEmailCopy as copy, topicChoices } from "@/data/contact";
import type { StoredRequest } from "@/lib/contact/store";

export const MAILJET_SEND_URL = "https://api.mailjet.com/v3.1/send";
export const DEFAULT_MAIL_TIMEOUT_MS = 10_000;

export interface ContactMessage {
  subject: string;
  text: string;
  html: string;
  replyTo: { email: string; name: string };
}

export interface MailConfig {
  apiKey: string;
  apiSecret: string;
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

/** Sends one message through the Mailjet Send API v3.1 (basic authentication, JSON body). */
export async function sendWithMailjet(
  message: ContactMessage,
  id: string,
  config: MailConfig,
): Promise<SendResult> {
  const fetchImpl = config.fetchImpl ?? fetch;
  const auth = Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString("base64");
  const body = {
    Messages: [
      {
        From: { Email: config.from },
        To: [{ Email: config.to }],
        ReplyTo: { Email: message.replyTo.email, Name: message.replyTo.name },
        Subject: message.subject,
        TextPart: message.text,
        HTMLPart: message.html,
        CustomID: id,
      },
    ],
  };

  let response: Response;
  try {
    response = await fetchImpl(config.endpoint ?? MAILJET_SEND_URL, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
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
  // A 2xx only means the request was accepted: the message itself must report "success".
  const payload: unknown = await response.json().catch(() => null);
  const messages =
    payload && typeof payload === "object" && "Messages" in payload
      ? (payload as { Messages: unknown }).Messages
      : null;
  const first: unknown = Array.isArray(messages) ? messages[0] : null;
  const status =
    first && typeof first === "object" && "Status" in first ? (first as { Status: unknown }).Status : null;
  return status === "success" ? { ok: true, status: response.status } : { ok: false, status: "rejected" };
}
