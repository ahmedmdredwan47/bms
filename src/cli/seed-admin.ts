import { createInterface } from "node:readline/promises";
import { loadEnvConfig } from "@next/env";
import { disconnectPrisma } from "@/db/prisma";
import {
  AdminBootstrapError,
  bootstrapInitialAdmin,
  sanitizeDiagnosticMessage,
  type AdminBootstrapResult,
} from "@/services/admin-bootstrap.service";
import { DEFAULT_ADMIN_NAME, type BootstrapAdminInput } from "@/validation/auth.schema";

export interface SeedAdminCliDependencies {
  env: Record<string, string | undefined>;
  loadEnv: () => void;
  bootstrapAdmin: (input: BootstrapAdminInput) => Promise<AdminBootstrapResult>;
  disconnect: () => Promise<void>;
  isInteractive: () => boolean;
  promptText: (label: string) => Promise<string>;
  promptSecret: (label: string) => Promise<string>;
  stdout: (line: string) => void;
  stderr: (line: string) => void;
}

function optionalNonEmpty(value: string | undefined): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

async function defaultPromptText(label: string): Promise<string> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    return await rl.question(label);
  } finally {
    rl.close();
  }
}

async function defaultPromptSecret(label: string): Promise<string> {
  const { stdin, stdout } = process;

  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("Interactive password input requires a TTY terminal.");
  }

  stdout.write(label);

  const wasRaw = Boolean(stdin.isRaw);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");

  return await new Promise<string>((resolve, reject) => {
    let value = "";

    const cleanup = () => {
      stdin.off("data", onData);
      if (typeof stdin.setRawMode === "function") {
        stdin.setRawMode(wasRaw);
      }
      stdin.pause();
    };

    const onData = (chunk: string) => {
      if (chunk.startsWith("\u001b")) {
        return;
      }

      for (const ch of chunk) {
        if (ch === "\u0003") {
          stdout.write("\n");
          cleanup();
          reject(new Error("Administrator bootstrap cancelled."));
          return;
        }
        if (ch === "\r" || ch === "\n") {
          stdout.write("\n");
          cleanup();
          resolve(value);
          return;
        }
        if (ch === "\u0008" || ch === "\u007f") {
          if (value.length > 0) {
            value = value.slice(0, -1);
          }
          continue;
        }
        if (ch.charCodeAt(0) < 32) {
          continue;
        }
        value += ch;
      }
    };

    stdin.on("data", onData);
  });
}

async function resolveAdminCredentials(
  deps: SeedAdminCliDependencies
): Promise<BootstrapAdminInput | null> {
  let name = optionalNonEmpty(deps.env.ADMIN_NAME);
  let email = optionalNonEmpty(deps.env.ADMIN_EMAIL);
  let password =
    typeof deps.env.ADMIN_PASSWORD === "string" && deps.env.ADMIN_PASSWORD.length > 0
      ? deps.env.ADMIN_PASSWORD
      : undefined;

  if (email && password) {
    return { name, email, password };
  }

  if (!deps.isInteractive()) {
    deps.stderr(
      "Error: ADMIN_EMAIL and ADMIN_PASSWORD environment variables are required when running non-interactively."
    );
    return null;
  }

  if (!email && !name) {
    const enteredName = (
      await deps.promptText(`Administrator display name [${DEFAULT_ADMIN_NAME}]: `)
    ).trim();
    if (enteredName.length > 0) {
      name = enteredName;
    }
  }

  if (!email) {
    email = (await deps.promptText("Administrator email: ")).trim();
  }

  if (!password) {
    const enteredPassword = await deps.promptSecret(
      "Administrator password (input hidden): "
    );
    const confirmPassword = await deps.promptSecret("Confirm administrator password: ");

    if (enteredPassword !== confirmPassword) {
      deps.stderr(
        "Error: Passwords do not match. Administrator account was not created."
      );
      return null;
    }

    password = enteredPassword;
  }

  return { name, email, password };
}

function formatResultMessage(result: AdminBootstrapResult): string[] {
  const headline =
    result.status === "created"
      ? "Initial administrator created successfully."
      : "Administrator account already exists; no changes were made.";

  const lines = [
    headline,
    `  User ID: ${result.user.id}`,
    `  Email:   ${result.user.email}`,
    `  Role:    ${result.user.role}`,
    `  Active:  ${String(result.user.isActive)}`,
  ];

  if (result.status === "already_exists" && !result.user.isActive) {
    lines.push(
      "Warning: The existing administrator account is currently inactive (isActive=false)."
    );
  }

  return lines;
}

/**
 * CLI entrypoint for provisioning the initial ADMIN account from environment
 * variables or interactive terminal prompts. Never logs secrets or hashes.
 */
export async function runSeedAdminCli(
  overrides?: Partial<SeedAdminCliDependencies>
): Promise<number> {
  const deps: SeedAdminCliDependencies = {
    env: overrides?.env ?? process.env,
    loadEnv:
      overrides?.loadEnv ??
      (() => {
        loadEnvConfig(process.cwd());
      }),
    bootstrapAdmin: overrides?.bootstrapAdmin ?? bootstrapInitialAdmin,
    disconnect: overrides?.disconnect ?? disconnectPrisma,
    isInteractive:
      overrides?.isInteractive ??
      (() => Boolean(process.stdin.isTTY && process.stdout.isTTY)),
    promptText: overrides?.promptText ?? defaultPromptText,
    promptSecret: overrides?.promptSecret ?? defaultPromptSecret,
    stdout: overrides?.stdout ?? ((line) => console.log(line)),
    stderr: overrides?.stderr ?? ((line) => console.error(line)),
  };

  try {
    deps.loadEnv();

    const credentials = await resolveAdminCredentials(deps);
    if (!credentials) {
      return 1;
    }

    const result = await deps.bootstrapAdmin(credentials);
    for (const line of formatResultMessage(result)) {
      deps.stdout(line);
    }

    return 0;
  } catch (error) {
    if (error instanceof AdminBootstrapError) {
      deps.stderr(`Error [${error.code}]: ${error.message}`);
      return 1;
    }

    const message =
      error instanceof Error
        ? sanitizeDiagnosticMessage(error.message)
        : "Unknown error during administrator bootstrap";
    deps.stderr(`Error: ${message}`);
    return 1;
  } finally {
    try {
      await deps.disconnect();
    } catch (disconnectError) {
      const message =
        disconnectError instanceof Error
          ? sanitizeDiagnosticMessage(disconnectError.message)
          : "Unknown disconnect error";
      deps.stderr(`Warning: Failed to close database pool cleanly: ${message}`);
    }
  }
}
