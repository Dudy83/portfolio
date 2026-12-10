// Server actions of the site (Astro Actions). The contact request is the single mutation.
import { ActionError, defineAction } from "astro:actions";
import { CONTACT_FROM_EMAIL, CONTACT_TO_EMAIL, DATA_DIR, MAIL_MODE, RESEND_API_KEY } from "astro:env/server";

import { handleContact } from "@/lib/contact/handle";
import { contactSchema } from "@/lib/contact/schema";

export const server = {
  contact: {
    send: defineAction({
      accept: "json",
      input: contactSchema,
      handler: async (input) => {
        const result = await handleContact(input, {
          mode: MAIL_MODE,
          dataDir: DATA_DIR,
          resend: {
            apiKey: RESEND_API_KEY,
            from: CONTACT_FROM_EMAIL,
            to: CONTACT_TO_EMAIL,
          },
        });
        if (!result.ok) {
          // The wizard shows its own French message; the code only tells what went wrong.
          throw new ActionError({
            code:
              result.reason === "timeout"
                ? "GATEWAY_TIMEOUT"
                : result.reason === "provider"
                  ? "BAD_GATEWAY"
                  : "INTERNAL_SERVER_ERROR",
            message: `contact-${result.reason}`,
          });
        }
        return { received: true };
      },
    }),
  },
};
