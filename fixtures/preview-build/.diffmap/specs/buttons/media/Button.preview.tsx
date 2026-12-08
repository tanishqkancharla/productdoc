import { Button } from "../../../../../previews-app/src/ui";

export default { component: Button, args: { children: "Save changes" } };

export const Primary = { args: { primary: true } };

export const Pending = {
  args: { primary: true, pending: true, children: "Saving…" },
  parameters: {
    docs: {
      description: {
        story:
          "While a request is in flight: a spinner, and the button can't be pressed again.",
      },
    },
  },
};
