import * as React from "react";
import { Slot } from "radix-ui";

/**
 * shadcn/ui button, unstyled on purpose: the look comes from the site's own classes
 * (`btn`, `pill-link`, section classes) passed through `className`.
 */
function Button({
  asChild = false,
  type = "button",
  ...props
}: React.ComponentProps<"button"> & { asChild?: boolean }) {
  if (asChild) {
    return <Slot.Root data-slot="button" {...props} />;
  }
  return <button data-slot="button" type={type} {...props} />;
}

export { Button };
