import * as React from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

/**
 * shadcn/ui radio group (Radix), unstyled on purpose: style it with the site's classes through `className`
 * and the `data-state="checked" | "unchecked"` attribute Radix sets on each item.
 */
function RadioGroup(props: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return <RadioGroupPrimitive.Root data-slot="radio-group" {...props} />;
}

function RadioGroupItem(props: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return <RadioGroupPrimitive.Item data-slot="radio-group-item" {...props} />;
}

function RadioGroupIndicator(props: React.ComponentProps<typeof RadioGroupPrimitive.Indicator>) {
  return <RadioGroupPrimitive.Indicator data-slot="radio-group-indicator" {...props} />;
}

export { RadioGroup, RadioGroupItem, RadioGroupIndicator };
