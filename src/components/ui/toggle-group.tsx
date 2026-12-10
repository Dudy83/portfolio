import * as React from "react";
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";

/**
 * shadcn/ui toggle group (Radix), unstyled on purpose: style it with the site's classes through `className`
 * and the `data-state="on" | "off"` attribute Radix sets on each item.
 */
function ToggleGroup(props: React.ComponentProps<typeof ToggleGroupPrimitive.Root>) {
  return <ToggleGroupPrimitive.Root data-slot="toggle-group" {...props} />;
}

function ToggleGroupItem(props: React.ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return <ToggleGroupPrimitive.Item data-slot="toggle-group-item" {...props} />;
}

export { ToggleGroup, ToggleGroupItem };
