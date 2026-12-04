import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  hashInvitationToken,
  RegistrationError,
  registerUserAccount,
} from "@/services/registration.service";

function createMockPrismaForRegistration(options?: {
  existingUser?: { id: string } | null;
  invitation?: {
    id: string;
    companyId: string;
    branchId: string | null;
    email: string;
    role: "OWNER" | "ADMIN" | "MANAGER" | "STAFF";
    allBranches: boolean;
    status: "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";
    expiresAt: Date;
    company: { id: string; isActive: boolean };
  } | null;
}) {
  const createdUsers: Array<Record<string, unknown>> = [];
  const createdAccounts: Array<Record<string, unknown>> = [];
  const createdMemberships: Array<Record<string, unknown>> = [];
  const createdAuditLogs: Array<Record<string, unknown>> = [];

  const tx = {
    companyInvitation: {
      findUnique: vi.fn().mockResolvedValue(options?.invitation ?? null),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    user: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const record = { id: "usr_new_1", ...data };
        createdUsers.push(record);
        return record;
      }),
    },
    account: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        createdAccounts.push(data);
        return { id: "acc_1", ...data };
      }),
    },
    companyMembership: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const record = { id: "mem_new_1", ...data };
        createdMemberships.push(record);
        return record;
      }),
    },
    membershipBranchAccess: {
      create: vi.fn(),
    },
    auditLog: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        createdAuditLogs.push(data);
        return { id: "log_1", ...data };
      }),
    },
  };

  const prisma = {
    user: {
      findFirst: vi.fn().mockResolvedValue(options?.existingUser ?? null),
    },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  } as unknown as PrismaClient;

  return {
    prisma,
    tx,
    createdUsers,
    createdAccounts,
    createdMemberships,
    createdAuditLogs,
  };
}

describe("registerUserAccount", () => {
  it("blocks uninvited sign-ups when AUTH_ALLOW_SIGNUP is false", async () => {
    const mock = createMockPrismaForRegistration();
    const hashPassword = vi.fn();

    await expect(
      registerUserAccount(
        {
          name: "New User",
          email: "new@company.com",
          password: "Password1",
        },
        {
          prisma: mock.prisma,
          hashPassword,
          allowPublicSignUp: () => false,
        }
      )
    ).rejects.toMatchObject({
      name: "RegistrationError",
      code: "SIGNUP_DISABLED",
      status: 403,
    });

    expect(hashPassword).not.toHaveBeenCalled();
  });

  it("registers user securely, hashes password, and forces STAFF role even if tampered", async () => {
    const mock = createMockPrismaForRegistration();
    const hashPassword = vi.fn(async () => "scrypt:hashed");

    const tamperedPayload = {
      name: "  Alice Wonder ",
      email: "ALICE@Company.COM",
      password: "StrongPassword1",
      role: "ADMIN",
    } as unknown as Parameters<typeof registerUserAccount>[0];

    const result = await registerUserAccount(tamperedPayload, {
      prisma: mock.prisma,
      hashPassword,
      allowPublicSignUp: () => true,
    });

    expect(hashPassword).toHaveBeenCalledWith("StrongPassword1");
    expect(result.user).toEqual({
      id: "usr_new_1",
      name: "Alice Wonder",
      email: "alice@company.com",
      role: "STAFF",
      isActive: true,
    });
    expect(result.acceptedCompanyId).toBeNull();
    expect(mock.createdAccounts[0]).toMatchObject({
      providerId: "credential",
      password: "scrypt:hashed",
    });
  });

  it("allows invited user to register even when public sign-up is disabled and enforces matching email", async () => {
    const rawToken = "invite-secret-token-123";
    const mock = createMockPrismaForRegistration({
      invitation: {
        id: "inv_1",
        companyId: "comp_1",
        branchId: "br_1",
        email: "invited@company.com",
        role: "MANAGER",
        allBranches: true,
        status: "PENDING",
        expiresAt: new Date("2026-12-30T00:00:00Z"),
        company: { id: "comp_1", isActive: true },
      },
    });

    await expect(
      registerUserAccount(
        {
          name: "Wrong Person",
          email: "attacker@evil.com",
          password: "StrongPassword1",
          inviteToken: rawToken,
        },
        {
          prisma: mock.prisma,
          hashPassword: async () => "scrypt:hash",
          allowPublicSignUp: () => false,
          now: () => new Date("2026-11-26T00:00:00Z"),
        }
      )
    ).rejects.toMatchObject({
      code: "INVITATION_EMAIL_MISMATCH",
      status: 403,
    });

    const accepted = await registerUserAccount(
      {
        name: "Invited Manager",
        email: "Invited@Company.com",
        password: "StrongPassword1",
        inviteToken: rawToken,
      },
      {
        prisma: mock.prisma,
        hashPassword: async () => "scrypt:hash",
        allowPublicSignUp: () => false,
        now: () => new Date("2026-11-26T00:00:00Z"),
      }
    );

    expect(mock.tx.companyInvitation.findUnique).toHaveBeenCalledWith({
      where: { tokenHash: hashInvitationToken(rawToken) },
      include: { company: { select: { id: true, isActive: true } } },
    });
    expect(accepted.acceptedCompanyId).toBe("comp_1");
    expect(mock.createdMemberships[0]).toMatchObject({
      companyId: "comp_1",
      role: "MANAGER",
      status: "ACTIVE",
    });
  });

  it("rejects duplicate emails with 409", async () => {
    const mock = createMockPrismaForRegistration({
      existingUser: { id: "usr_existing" },
    });

    await expect(
      registerUserAccount(
        {
          name: "Duplicate",
          email: "existing@company.com",
          password: "StrongPassword1",
        },
        {
          prisma: mock.prisma,
          hashPassword: async () => "scrypt:hash",
          allowPublicSignUp: () => true,
        }
      )
    ).rejects.toBeInstanceOf(RegistrationError);
  });
});
