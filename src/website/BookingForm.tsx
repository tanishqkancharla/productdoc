import {
  Button,
  type ButtonVariantColor,
  NumberField,
  Text,
  TextField,
  colors,
  flex,
} from "maui";
import { style, useStyles } from "purse-styles";

export type BookingState = "default" | "loading" | "error";

/** Brand colors for Maui buttons, which take an opaque color. */
export const brand = {
  explain: "#d946ef",
  plan: "#0d9488",
  review: "#f97316",
} satisfies Record<string, ButtonVariantColor>;

/** The example app's booking form, the component the homepage's documents preview. */
export function BookingForm(props: {
  state: BookingState;
  color: ButtonVariantColor;
}) {
  const form = useStyles(formStyle);
  return (
    <div className={form}>
      <TextField aria-label="Email" value="ada@tably.com" onChange={() => {}} />
      <NumberField
        aria-label="Party size"
        defaultValue={8}
        minValue={1}
        maxValue={12}
        isInvalid={props.state === "error"}
      />
      {props.state === "error" && (
        <Text size="xs" style={{ color: colors.red[11] }}>
          No tables left at 7pm. Try 8:30?
        </Text>
      )}
      <Button
        variant="primary"
        variantColor={props.color}
        isPending={props.state === "loading"}
        pendingLabel="Finding a table…"
      >
        Find a table
      </Button>
    </div>
  );
}

const formStyle = style(flex({ direction: "column", gap: 3 }), {
  width: "min(240px, 100%)",
  color: colors.gray[12],
});
