// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignInForm } from "@/components/auth/sign-in-form";

const pushMock = vi.fn();
const refreshMock = vi.fn();
const signInEmailMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}));

vi.mock("@/lib/auth/auth-client", () => ({
  authClient: {
    signIn: {
      email: (...args: unknown[]) => signInEmailMock(...args),
    },
  },
}));

describe("SignInForm", () => {
  beforeEach(() => {
    pushMock.mockReset();
    refreshMock.mockReset();
    signInEmailMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("validates email and password before submitting", async () => {
    const user = userEvent.setup();
    render(<SignInForm />);

    await user.type(screen.getByLabelText(/work email/i), "invalid-email");
    await user.type(screen.getByLabelText(/password/i), "short");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(
      await screen.findByText(/password must be at least 8 characters/i)
    ).toBeInTheDocument();
    expect(signInEmailMock).not.toHaveBeenCalled();
  });

  it("submits normalized credentials and navigates on success", async () => {
    const user = userEvent.setup();
    signInEmailMock.mockResolvedValueOnce({ data: { user: { id: "u1" } }, error: null });

    render(<SignInForm />);

    await user.type(screen.getByLabelText(/work email/i), "Owner@Company.COM");
    await user.type(screen.getByLabelText(/password/i), "StrongPassword1");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(signInEmailMock).toHaveBeenCalledWith({
        email: "owner@company.com",
        password: "StrongPassword1",
      });
    });

    expect(pushMock).toHaveBeenCalledWith("/");
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("renders error alert when authentication fails", async () => {
    const user = userEvent.setup();
    signInEmailMock.mockResolvedValueOnce({
      data: null,
      error: { message: "Invalid email or password" },
    });

    render(<SignInForm />);

    await user.type(screen.getByLabelText(/work email/i), "owner@company.com");
    await user.type(screen.getByLabelText(/password/i), "WrongPassword1");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password"
    );
    expect(pushMock).not.toHaveBeenCalled();
  });
});
