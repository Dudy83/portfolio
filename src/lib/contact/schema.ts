import { z } from "zod";

import { BUDGET_VALUES, TOPIC_VALUES, validationMessages as m } from "@/data/contact";

/** Limits of the contact request, shared by the wizard (field attributes) and the server. */
export const CONTACT_LIMITS = {
  messageMin: 10,
  messageMax: 5000,
  nameMin: 2,
  nameMax: 120,
  emailMax: 254,
  companyMax: 160,
  trapMax: 500,
} as const;

/** Same rule as the validated mockup. */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Empty strings become `undefined`, so optional answers are simply absent from the output. */
const emptyToUndefined = <T extends string>(value: T | undefined): T | undefined => value || undefined;

/**
 * The contact request. The wizard keeps every field as a string (empty when unanswered);
 * the parsed output is trimmed and drops the optional answers left empty.
 */
export const contactSchema = z.object({
  topic: z.string({ error: m.topic }).pipe(z.enum(TOPIC_VALUES, { error: m.topic })),
  message: z
    .string({ error: m.message })
    .trim()
    .min(CONTACT_LIMITS.messageMin, { error: m.message })
    .max(CONTACT_LIMITS.messageMax, { error: m.messageTooLong }),
  budget: z
    .union([z.literal(""), z.enum(BUDGET_VALUES)], { error: m.budget })
    .optional()
    .transform(emptyToUndefined),
  name: z
    .string({ error: m.name })
    .trim()
    .min(CONTACT_LIMITS.nameMin, { error: m.name })
    .max(CONTACT_LIMITS.nameMax, { error: m.nameTooLong }),
  email: z
    .string({ error: m.email })
    .trim()
    .max(CONTACT_LIMITS.emailMax, { error: m.email })
    .regex(EMAIL_PATTERN, { error: m.email }),
  company: z
    .string({ error: m.company })
    .trim()
    .max(CONTACT_LIMITS.companyMax, { error: m.company })
    .optional()
    .transform(emptyToUndefined),
  // Honeypot: visitors never see it, robots fill it in. Accepted here, handled by the server.
  website: z.string().max(CONTACT_LIMITS.trapMax).optional(),
});

/** Values held by the wizard. */
export type ContactFormValues = z.input<typeof contactSchema>;
/** A validated request, as the server receives it. */
export type ContactRequest = z.output<typeof contactSchema>;

/** Fields validated by each step of the wizard, in order. */
export const STEP_FIELDS = [
  ["topic"],
  ["message", "budget"],
  ["name", "email", "company"],
] as const satisfies ReadonlyArray<ReadonlyArray<keyof ContactFormValues>>;
