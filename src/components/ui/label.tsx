import * as React from "react";
import { Label as LabelPrimitive } from "radix-ui";

/** shadcn/ui label (Radix), unstyled on purpose: the look comes from the site's classes passed through `className`. */
function Label(props: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return <LabelPrimitive.Root data-slot="label" {...props} />;
}

export { Label };
