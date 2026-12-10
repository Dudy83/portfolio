import * as React from "react";

/** shadcn/ui input, unstyled on purpose: the look comes from the site's classes passed through `className`. */
function Input(props: React.ComponentProps<"input">) {
  return <input data-slot="input" {...props} />;
}

export { Input };
