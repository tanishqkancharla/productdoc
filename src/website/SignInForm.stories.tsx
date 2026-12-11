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

// Each flow step acts on the component left by its parent.
export const ChooseAccount: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Continue with Google" }),
    );
  },
};

export const LinkExisting: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "ada@notely.app" }),
    );
    await canvas.findByText("You already have an account");
  },
};

export const WelcomeBack: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Link Google to this account" }),
    );
  },
};

export const NewAccount: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "ada@gmail.com" }),
    );
    await canvas.findByText("Welcome to Notely, Ada");
  },
};
