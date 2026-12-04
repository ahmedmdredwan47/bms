import { describe, expect, it, vi } from "vitest";
import { runSeedAdminCli } from "@/cli/seed-admin";
import { AdminBootstrapError } from "@/services/admin-bootstrap.service";

describe("runSeedAdminCli", () => {
  it("uses environment credentials without prompting and never logs secrets", async () => {
    const stdoutLogs: string[] = [];
    const stderrLogs: string[] = [];
    const bootstrapAdmin = vi.fn(async () => ({
      status: "created" as const,
      user: {
        id: "usr_1",
        name: "Owner",
        email: "owner@company.com",
        role: "ADMIN" as const,
        isActive: true,
      },
    }));
    const disconnect = vi.fn(async () => {});
    const promptText = vi.fn();
    const promptSecret = vi.fn();

    const secretPassword = "SuperSecretPassword123";
    const exitCode = await runSeedAdminCli({
      env: {
        ADMIN_NAME: "Owner",
        ADMIN_EMAIL: "owner@company.com",
        ADMIN_PASSWORD: secretPassword,
      },
      loadEnv: vi.fn(),
      bootstrapAdmin,
      disconnect,
      isInteractive: () => false,
      promptText,
      promptSecret,
      stdout: (line) => stdoutLogs.push(line),
      stderr: (line) => stderrLogs.push(line),
    });

    expect(exitCode).toBe(0);
    expect(promptText).not.toHaveBeenCalled();
    expect(promptSecret).not.toHaveBeenCalled();
    expect(bootstrapAdmin).toHaveBeenCalledWith({
      name: "Owner",
      email: "owner@company.com",
      password: secretPassword,
    });
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(stdoutLogs.join("\n")).toContain(
      "Initial administrator created successfully."
    );
    expect(stdoutLogs.join("\n")).not.toContain(secretPassword);
    expect(stderrLogs).toHaveLength(0);
  });

  it("exits 0 with clear notice when administrator already exists", async () => {
    const stdoutLogs: string[] = [];
    const stderrLogs: string[] = [];

    const exitCode = await runSeedAdminCli({
      env: {
        ADMIN_EMAIL: "admin@company.com",
        ADMIN_PASSWORD: "StrongPassword1",
      },
      loadEnv: vi.fn(),
      bootstrapAdmin: vi.fn(async () => ({
        status: "already_exists" as const,
        user: {
          id: "usr_1",
          name: "System Administrator",
          email: "admin@company.com",
          role: "ADMIN" as const,
          isActive: true,
        },
      })),
      disconnect: vi.fn(async () => {}),
      isInteractive: () => false,
      stdout: (line) => stdoutLogs.push(line),
      stderr: (line) => stderrLogs.push(line),
    });

    expect(exitCode).toBe(0);
    expect(stdoutLogs.join("\n")).toContain("already exists");
    expect(stderrLogs).toHaveLength(0);
  });

  it("supports interactive prompts when environment credentials are absent", async () => {
    const stdoutLogs: string[] = [];
    const stderrLogs: string[] = [];
    const bootstrapAdmin = vi.fn(async () => ({
      status: "created" as const,
      user: {
        id: "usr_interactive",
        name: "System Administrator",
        email: "admin@company.com",
        role: "ADMIN" as const,
        isActive: true,
      },
    }));

    const promptText = vi
      .fn()
      .mockResolvedValueOnce("")
      .mockResolvedValueOnce("admin@company.com");
    const promptSecret = vi
      .fn()
      .mockResolvedValueOnce("InteractivePass1")
      .mockResolvedValueOnce("InteractivePass1");

    const exitCode = await runSeedAdminCli({
      env: {},
      loadEnv: vi.fn(),
      bootstrapAdmin,
      disconnect: vi.fn(async () => {}),
      isInteractive: () => true,
      promptText,
      promptSecret,
      stdout: (line) => stdoutLogs.push(line),
      stderr: (line) => stderrLogs.push(line),
    });

    expect(exitCode).toBe(0);
    expect(bootstrapAdmin).toHaveBeenCalledWith({
      name: undefined,
      email: "admin@company.com",
      password: "InteractivePass1",
    });
    expect(stdoutLogs.join("\n")).not.toContain("InteractivePass1");
    expect(stderrLogs).toHaveLength(0);
  });

  it("rejects mismatched confirmation password in interactive mode", async () => {
    const stderrLogs: string[] = [];
    const bootstrapAdmin = vi.fn();

    const exitCode = await runSeedAdminCli({
      env: {},
      loadEnv: vi.fn(),
      bootstrapAdmin,
      disconnect: vi.fn(async () => {}),
      isInteractive: () => true,
      promptText: vi
        .fn()
        .mockResolvedValueOnce("")
        .mockResolvedValueOnce("admin@company.com"),
      promptSecret: vi
        .fn()
        .mockResolvedValueOnce("StrongPassword1")
        .mockResolvedValueOnce("DifferentPassword2"),
      stdout: vi.fn(),
      stderr: (line) => stderrLogs.push(line),
    });

    expect(exitCode).toBe(1);
    expect(bootstrapAdmin).not.toHaveBeenCalled();
    expect(stderrLogs.join("\n")).toContain("Passwords do not match");
  });

  it("returns exit code 1 when running non-interactively without env credentials", async () => {
    const stderrLogs: string[] = [];
    const disconnect = vi.fn(async () => {});

    const exitCode = await runSeedAdminCli({
      env: {},
      loadEnv: vi.fn(),
      bootstrapAdmin: vi.fn(),
      disconnect,
      isInteractive: () => false,
      stdout: vi.fn(),
      stderr: (line) => stderrLogs.push(line),
    });

    expect(exitCode).toBe(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(stderrLogs.join("\n")).toContain("ADMIN_EMAIL and ADMIN_PASSWORD");
  });

  it("returns exit code 1 and prints clear error on non-admin conflict", async () => {
    const stderrLogs: string[] = [];
    const disconnect = vi.fn(async () => {});

    const exitCode = await runSeedAdminCli({
      env: {
        ADMIN_EMAIL: "staff@company.com",
        ADMIN_PASSWORD: "StrongPassword1",
      },
      loadEnv: vi.fn(),
      bootstrapAdmin: vi.fn(async () => {
        throw new AdminBootstrapError(
          "NON_ADMIN_USER_EXISTS",
          'Cannot bootstrap administrator: an account with email "staff@company.com" already exists with role "STAFF".'
        );
      }),
      disconnect,
      isInteractive: () => false,
      stdout: vi.fn(),
      stderr: (line) => stderrLogs.push(line),
    });

    expect(exitCode).toBe(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(stderrLogs.join("\n")).toContain("NON_ADMIN_USER_EXISTS");
  });
});
