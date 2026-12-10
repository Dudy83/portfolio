import * as React from "react";

/** shadcn/ui textarea, unstyled on purpose: the look comes from the site's classes passed through `className`. */
function Textarea(props: React.ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" {...props} />;
}

export { Textarea };
