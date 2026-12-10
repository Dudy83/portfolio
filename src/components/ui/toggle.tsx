import * as React from "react";
import { Toggle as TogglePrimitive } from "radix-ui";

/**
 * shadcn/ui toggle (Radix), unstyled on purpose: style it with the site's classes through `className`
 * and the `data-state="on" | "off"` attribute Radix sets.
 */
function Toggle(props: React.ComponentProps<typeof TogglePrimitive.Root>) {
  return <TogglePrimitive.Root data-slot="toggle" {...props} />;
}

export { Toggle };
