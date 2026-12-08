import type { Meta, StoryObj } from "@storybook/react";
import { BookingForm, brand } from "./BookingForm.tsx";

const meta = {
  title: "Tably/Booking form",
  component: BookingForm,
  args: { state: "default", color: brand.explain },
} satisfies Meta<typeof BookingForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Loading: Story = { args: { state: "loading" } };

export const Error: Story = { args: { state: "error" } };
