import * as React from "react";
import { Accordion as AccordionPrimitive } from "radix-ui";

/**
 * shadcn/ui accordion (Radix), unstyled on purpose: style it with the site's classes through `className`
 * and the `data-state="open" | "closed"` and `data-orientation` attributes Radix sets.
 * The content exposes `--radix-accordion-content-height` and `--radix-accordion-content-width`
 * for open and close animations.
 */
function Accordion(props: React.ComponentProps<typeof AccordionPrimitive.Root>) {
  return <AccordionPrimitive.Root data-slot="accordion" {...props} />;
}

function AccordionItem(props: React.ComponentProps<typeof AccordionPrimitive.Item>) {
  return <AccordionPrimitive.Item data-slot="accordion-item" {...props} />;
}

/** Heading that wraps the trigger. Use `asChild` with an `<h3>` (or another level) to pick the level. */
function AccordionHeader(props: React.ComponentProps<typeof AccordionPrimitive.Header>) {
  return <AccordionPrimitive.Header data-slot="accordion-header" {...props} />;
}

function AccordionTrigger(props: React.ComponentProps<typeof AccordionPrimitive.Trigger>) {
  return <AccordionPrimitive.Trigger data-slot="accordion-trigger" {...props} />;
}

function AccordionContent(props: React.ComponentProps<typeof AccordionPrimitive.Content>) {
  return <AccordionPrimitive.Content data-slot="accordion-content" {...props} />;
}

export { Accordion, AccordionItem, AccordionHeader, AccordionTrigger, AccordionContent };
