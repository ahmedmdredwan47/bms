import "server-only";

import { getPrismaClient, type PrismaClient } from "@/db/prisma";
import { getAuth } from "@/lib/auth/auth";
import {
  EnvConfigurationError,
  getAuthBaseUrl,
  requireAuthSecret,
  requireDatabaseUrl,
} from "@/lib/env";
import {
  bootstrapAdminSchema,
  type BootstrapAdminInput,
  type UserRoleInput,
} from "@/validation/auth.schema";
import { EnvValidationError } from "@/validation/env.schema";

export type AdminBootstrapStatus = "created" | "already_exists";

export type AdminBootstrapErrorCode =
  "INVALID_CONFIGURATION" | "INVALID_INPUT" | "NON_ADMIN_USER_EXISTS" | "DUPLICATE_EMAIL";

export interface AdminBootstrapUserRecord {
  id: string;
  name: string;
  email: string;
  role: UserRoleInput;
  isActive: boolean;
}

export interface AdminBootstrapResult {
  status: AdminBootstrapStatus;
  user: AdminBootstrapUserRecord;
}

export interface AdminBootstrapTransactionClient {
  user: {
    findFirst: (args: {
      where: { email: { equals: string; mode: "insensitive" } };
      select: {
        id: true;
        name: true;
        email: true;
        role: true;
        isActive: true;
      };
    }) => Promise<AdminBootstrapUserRecord | null>;
    create: (args: {
      data: {
        name: string;
        email: string;
        emailVerified: boolean;
        role: "ADMIN";
        isActive: boolean;
      };
      select: {
        id: true;
        name: true;
        email: true;
        role: true;
        isActive: true;
      };
    }) => Promise<AdminBootstrapUserRecord>;
  };
  account: {
    create: (args: {
      data: {
        userId: string;
        providerId: "credential";
        accountId: string;
        password: string;
      };
      select: {
        id: true;
      };
    }) => Promise<{ id: string }>;
  };
}

export interface AdminBootstrapDbClient {
  user: AdminBootstrapTransactionClient["user"];
  $transaction: <T>(
    fn: (tx: AdminBootstrapTransactionClient) => Promise<T>
  ) => Promise<T>;
}

export interface AdminBootstrapDependencies {
  db: AdminBootstrapDbClient;
  hashPassword: (password: string) => Promise<string>;
  validateAuthConfig: () => void;
}

export class AdminBootstrapError extends Error {
  readonly code: AdminBootstrapErrorCode;
  readonly issues?: Record<string, string[]>;

  constructor(
    code: AdminBootstrapErrorCode,
    message: string,
    issues?: Record<string, string[]>
  ) {
    super(message);
    this.name = "AdminBootstrapError";
    this.code = code;
    this.issues = issues;
  }
}

const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
} as const;

export function sanitizeDiagnosticMessage(message: string): string {
  return message.replace(
    /\b(?:postgres(?:ql)?):\/\/[^\s"'`]+/gi,
    "[REDACTED_DATABASE_URL]"
  );
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function formatValidationErrors(fieldErrors: Record<string, string[] | undefined>): {
  summary: string;
  issues: Record<string, string[]>;
} {
  const issues: Record<string, string[]> = {};
  const parts: string[] = [];

  for (const [field, messages] of Object.entries(fieldErrors)) {
    if (messages && messages.length > 0) {
      issues[field] = messages;
      parts.push(`${field}: ${messages.join(", ")}`);
    }
  }

  return {
    summary:
      parts.length > 0
        ? `Invalid administrator input (${parts.join("; ")})`
        : "Invalid administrator input",
    issues,
  };
}

function assertNonAdminCannotBePromoted(existing: AdminBootstrapUserRecord): void {
  if (existing.role !== "ADMIN") {
    throw new AdminBootstrapError(
      "NON_ADMIN_USER_EXISTS",
      `Cannot bootstrap administrator: an account with email "${existing.email}" already exists with role "${existing.role}". Existing non-admin accounts are never promoted automatically.`
    );
  }
}

function findUserByEmail(
  client: Pick<AdminBootstrapTransactionClient, "user">,
  email: string
): Promise<AdminBootstrapUserRecord | null> {
  return client.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: USER_SELECT,
  });
}

function defaultValidateAuthConfig(): void {
  try {
    requireDatabaseUrl();
    requireAuthSecret();
    getAuthBaseUrl();
  } catch (error) {
    if (error instanceof EnvConfigurationError || error instanceof EnvValidationError) {
      throw new AdminBootstrapError("INVALID_CONFIGURATION", error.message);
    }
    throw error;
  }
}

async function defaultHashPassword(password: string): Promise<string> {
  const authContext = await getAuth().$context;
  return authContext.password.hash(password);
}

function createPrismaBootstrapClient(prisma: PrismaClient): AdminBootstrapDbClient {
  return {
    user: {
      findFirst: (args) => prisma.user.findFirst(args),
      create: (args) => prisma.user.create(args),
    },
    $transaction: (fn) => prisma.$transaction((tx) => fn(tx)),
  };
}

/**
 * Idempotently provisions the initial ADMIN account using Better Auth's configured
 * password hashing mechanism inside an atomic database transaction.
 */
export async function bootstrapInitialAdmin(
  input: BootstrapAdminInput,
  overrides?: Partial<AdminBootstrapDependencies>
): Promise<AdminBootstrapResult> {
  const parsed = bootstrapAdminSchema.safeParse(input);

  if (!parsed.success) {
    const { summary, issues } = formatValidationErrors(
      parsed.error.flatten().fieldErrors
    );
    throw new AdminBootstrapError("INVALID_INPUT", summary, issues);
  }

  const validated = parsed.data;
  const validateAuthConfig = overrides?.validateAuthConfig ?? defaultValidateAuthConfig;
  validateAuthConfig();

  const db = overrides?.db ?? createPrismaBootstrapClient(getPrismaClient());
  const hashPassword = overrides?.hashPassword ?? defaultHashPassword;

  try {
    return await db.$transaction(async (tx) => {
      const existing = await findUserByEmail(tx, validated.email);
      if (existing) {
        assertNonAdminCannotBePromoted(existing);
        return {
          status: "already_exists",
          user: existing,
        };
      }

      const passwordHash = await hashPassword(validated.password);

      const createdUser = await tx.user.create({
        data: {
          name: validated.name,
          email: validated.email,
          emailVerified: true,
          role: "ADMIN",
          isActive: true,
        },
        select: USER_SELECT,
      });

      await tx.account.create({
        data: {
          userId: createdUser.id,
          providerId: "credential",
          accountId: createdUser.id,
          password: passwordHash,
        },
        select: {
          id: true,
        },
      });

      return {
        status: "created",
        user: createdUser,
      };
    });
  } catch (error) {
    if (error instanceof AdminBootstrapError) {
      throw error;
    }

    if (isUniqueConstraintError(error)) {
      const concurrentUser = await findUserByEmail(db, validated.email);
      if (concurrentUser) {
        assertNonAdminCannotBePromoted(concurrentUser);
        return {
          status: "already_exists",
          user: concurrentUser,
        };
      }

      throw new AdminBootstrapError(
        "DUPLICATE_EMAIL",
        `Cannot bootstrap administrator: an account with email "${validated.email}" already exists or conflicted during creation.`
      );
    }

    throw error;
  }
}
