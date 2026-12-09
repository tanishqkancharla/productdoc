import type { Meta, StoryObj } from "@storybook/react";
import { SignInForm } from "./SignInForm.tsx";

const meta = {
  title: "Notely/Sign in",
  component: SignInForm,
  args: { state: "default" },
} satisfies Meta<typeof SignInForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Loading: Story = { args: { state: "loading" } };

export const Error: Story = { args: { state: "error" } };
