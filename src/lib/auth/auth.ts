import "server-only";

import { betterAuth } from "better-auth/minimal";
import { createAuthMiddleware, APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { getPrismaClient } from "@/db/prisma";
import { sendPasswordResetEmail } from "@/lib/email";
import { getAuthBaseUrl, getServerEnv, requireAuthSecret } from "@/lib/env";
import { registerUserSchema } from "@/validation/auth.schema";
import { parsePublicEnv } from "@/validation/env.schema";

function createAuthInstance() {
  const env = getServerEnv();
  const publicEnv = parsePublicEnv(process.env);
  const baseURL = getAuthBaseUrl();
  const secret = requireAuthSecret();
  const prisma = getPrismaClient();

  const platformOrigins = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
    process.env.RENDER_EXTERNAL_URL,
  ]
    .map((value) => {
      const trimmed = value?.trim();
      if (!trimmed) return undefined;
      return trimmed.startsWith("http://") || trimmed.startsWith("https://")
        ? trimmed
        : `https://${trimmed}`;
    })
    .filter((origin): origin is string => Boolean(origin));

  const trustedOrigins = Array.from(
    new Set(
      [baseURL, publicEnv.NEXT_PUBLIC_APP_URL, ...platformOrigins].filter(
        (origin): origin is string => Boolean(origin)
      )
    )
  );

  return betterAuth({
    appName: publicEnv.NEXT_PUBLIC_APP_NAME,
    baseURL,
    secret,
    trustedOrigins,
    database: prismaAdapter(prisma, {
      provider: "postgresql",
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: !env.AUTH_ALLOW_SIGNUP,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, url }) => {
        await sendPasswordResetEmail({
          to: user.email,
          userName: user.name,
          resetUrl: url,
          appName: publicEnv.NEXT_PUBLIC_APP_NAME,
        });
      },
    },
    rateLimit: {
      enabled: env.NODE_ENV === "production",
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": {
          window: 60,
          max: 10,
        },
        "/sign-up/email": {
          window: 60,
          max: 5,
        },
        "/request-password-reset": {
          window: 60,
          max: 5,
        },
        "/reset-password": {
          window: 60,
          max: 10,
        },
      },
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "STAFF",
          input: false,
        },
        isActive: {
          type: "boolean",
          required: false,
          defaultValue: true,
          input: false,
        },
        phone: {
          type: "string",
          required: false,
          input: true,
        },
        jobTitle: {
          type: "string",
          required: false,
          input: true,
        },
        timezone: {
          type: "string",
          required: false,
          defaultValue: "UTC",
          input: true,
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: true,
        maxAge: 60 * 5,
      },
      additionalFields: {
        activeCompanyId: {
          type: "string",
          required: false,
          input: false,
        },
        activeBranchId: {
          type: "string",
          required: false,
          input: false,
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-up/email") {
          const parsed = registerUserSchema.omit({ role: true }).safeParse(ctx.body);
          if (!parsed.success) {
            const firstMessage =
              parsed.error.issues[0]?.message ?? "Invalid registration details";
            throw new APIError("BAD_REQUEST", {
              message: firstMessage,
            });
          }
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            return {
              data: {
                ...user,
                email: user.email.trim().toLowerCase(),
                role: "STAFF",
                isActive: true,
              },
            };
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const userRecord = await prisma.user.findUnique({
              where: { id: session.userId },
              select: { isActive: true },
            });

            if (!userRecord || !userRecord.isActive) {
              return false;
            }

            if (session.activeCompanyId) {
              return { data: session };
            }

            const defaultMembership = await prisma.companyMembership.findFirst({
              where: {
                userId: session.userId,
                status: "ACTIVE",
                company: { isActive: true },
              },
              orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
              select: {
                companyId: true,
                defaultBranchId: true,
                role: true,
                allBranches: true,
                branchAssignments: {
                  select: { branchId: true },
                },
                company: {
                  select: {
                    branches: {
                      where: { isActive: true },
                      orderBy: [{ isHeadquarters: "desc" }, { createdAt: "asc" }],
                      select: { id: true },
                    },
                  },
                },
              },
            });

            if (!defaultMembership) {
              return { data: session };
            }

            const activeBranches = defaultMembership.company.branches;
            const hasFullBranchAccess =
              defaultMembership.role === "OWNER" ||
              defaultMembership.role === "ADMIN" ||
              defaultMembership.allBranches;

            const accessibleBranchIds = hasFullBranchAccess
              ? activeBranches.map((branch) => branch.id)
              : defaultMembership.branchAssignments
                  .map((assignment) => assignment.branchId)
                  .filter((id) => activeBranches.some((branch) => branch.id === id));

            const resolvedBranchId =
              defaultMembership.defaultBranchId &&
              accessibleBranchIds.includes(defaultMembership.defaultBranchId)
                ? defaultMembership.defaultBranchId
                : (accessibleBranchIds[0] ?? null);

            return {
              data: {
                ...session,
                activeCompanyId: defaultMembership.companyId,
                activeBranchId: resolvedBranchId,
              },
            };
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export type AuthInstance = ReturnType<typeof createAuthInstance>;

const globalForAuth = globalThis as unknown as {
  betterAuthInstance?: AuthInstance;
};

/**
 * Lazily initializes and caches the Better Auth instance so Next.js build-time
 * static analysis does not fail before runtime environment secrets are supplied.
 */
export function getAuth(): AuthInstance {
  if (globalForAuth.betterAuthInstance) {
    return globalForAuth.betterAuthInstance;
  }

  const instance = createAuthInstance();
  globalForAuth.betterAuthInstance = instance;
  return instance;
}
