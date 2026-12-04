import { describe, expect, it, vi } from "vitest";
import {
  AdminBootstrapError,
  bootstrapInitialAdmin,
  type AdminBootstrapDbClient,
  type AdminBootstrapTransactionClient,
  type AdminBootstrapUserRecord,
} from "@/services/admin-bootstrap.service";

interface StoredAccount {
  id: string;
  userId: string;
  providerId: string;
  accountId: string;
  password: string;
}

function createInMemoryMockDb(initial?: {
  users?: AdminBootstrapUserRecord[];
  accounts?: StoredAccount[];
}) {
  const users: AdminBootstrapUserRecord[] = [...(initial?.users ?? [])];
  const accounts: StoredAccount[] = [...(initial?.accounts ?? [])];

  const findFirst = vi.fn(
    async (args: { where: { email: { equals: string; mode: "insensitive" } } }) => {
      const targetEmail = args.where.email.equals.toLowerCase();
      return users.find((u) => u.email.toLowerCase() === targetEmail) ?? null;
    }
  );

  const userCreate = vi.fn(
    async (args: {
      data: {
        name: string;
        email: string;
        emailVerified: boolean;
        role: "ADMIN";
        isActive: boolean;
      };
    }) => {
      const duplicate = users.some(
        (u) => u.email.toLowerCase() === args.data.email.toLowerCase()
      );
      if (duplicate) {
        throw Object.assign(
          new Error("Unique constraint failed on the fields: (`email`)"),
          {
            code: "P2002",
          }
        );
      }

      const created: AdminBootstrapUserRecord = {
        id: `usr_${users.length + 1}`,
        name: args.data.name,
        email: args.data.email,
        role: args.data.role,
        isActive: args.data.isActive,
      };
      users.push(created);
      return created;
    }
  );

  const accountCreate = vi.fn(
    async (args: {
      data: {
        userId: string;
        providerId: "credential";
        accountId: string;
        password: string;
      };
    }) => {
      const created: StoredAccount = {
        id: `acc_${accounts.length + 1}`,
        ...args.data,
      };
      accounts.push(created);
      return { id: created.id };
    }
  );

  const tx: AdminBootstrapTransactionClient = {
    user: {
      findFirst,
      create: userCreate,
    },
    account: {
      create: accountCreate,
    },
  };

  const db: AdminBootstrapDbClient = {
    user: tx.user,
    $transaction: vi.fn(async (fn) => {
      const userSnapshot = [...users];
      const accountSnapshot = [...accounts];
      try {
        return await fn(tx);
      } catch (error) {
        users.splice(0, users.length, ...userSnapshot);
        accounts.splice(0, accounts.length, ...accountSnapshot);
        throw error;
      }
    }),
  };

  return {
    db,
    users,
    accounts,
    spies: {
      findFirst,
      userCreate,
      accountCreate,
    },
  };
}

describe("bootstrapInitialAdmin", () => {
  it("creates the initial ADMIN user and credential account inside a transaction", async () => {
    const mockDb = createInMemoryMockDb();
    const hashPassword = vi.fn(async (password: string) => `scrypt:${password.length}`);
    const validateAuthConfig = vi.fn();

    const result = await bootstrapInitialAdmin(
      {
        name: "  Primary Owner ",
        email: "  Owner@Company.COM ",
        password: "StrongPassword1",
      },
      {
        db: mockDb.db,
        hashPassword,
        validateAuthConfig,
      }
    );

    expect(validateAuthConfig).toHaveBeenCalledTimes(1);
    expect(hashPassword).toHaveBeenCalledTimes(1);
    expect(hashPassword).toHaveBeenCalledWith("StrongPassword1");
    expect(result).toEqual({
      status: "created",
      user: {
        id: "usr_1",
        name: "Primary Owner",
        email: "owner@company.com",
        role: "ADMIN",
        isActive: true,
      },
    });

    expect(mockDb.users).toHaveLength(1);
    expect(mockDb.accounts).toEqual([
      {
        id: "acc_1",
        userId: "usr_1",
        providerId: "credential",
        accountId: "usr_1",
        password: "scrypt:15",
      },
    ]);
  });

  it("is idempotent when run twice and does not create duplicate users or accounts", async () => {
    const mockDb = createInMemoryMockDb();
    const hashPassword = vi.fn(async () => "hashed_secret_1");
    const validateAuthConfig = vi.fn();

    const first = await bootstrapInitialAdmin(
      {
        email: "admin@company.com",
        password: "StrongPassword1",
      },
      {
        db: mockDb.db,
        hashPassword,
        validateAuthConfig,
      }
    );

    const second = await bootstrapInitialAdmin(
      {
        email: "ADMIN@company.com",
        password: "StrongPassword1",
      },
      {
        db: mockDb.db,
        hashPassword,
        validateAuthConfig,
      }
    );

    expect(first.status).toBe("created");
    expect(second.status).toBe("already_exists");
    expect(second.user.id).toBe(first.user.id);
    expect(mockDb.users).toHaveLength(1);
    expect(mockDb.accounts).toHaveLength(1);
    expect(mockDb.spies.userCreate).toHaveBeenCalledTimes(1);
    expect(mockDb.spies.accountCreate).toHaveBeenCalledTimes(1);
    expect(hashPassword).toHaveBeenCalledTimes(1);
  });

  it("preserves an existing administrator's password on subsequent runs", async () => {
    const mockDb = createInMemoryMockDb({
      users: [
        {
          id: "usr_existing_admin",
          name: "System Administrator",
          email: "admin@company.com",
          role: "ADMIN",
          isActive: true,
        },
      ],
      accounts: [
        {
          id: "acc_existing_admin",
          userId: "usr_existing_admin",
          providerId: "credential",
          accountId: "usr_existing_admin",
          password: "original-scrypt-hash",
        },
      ],
    });
    const hashPassword = vi.fn();

    const result = await bootstrapInitialAdmin(
      {
        email: "admin@company.com",
        password: "CompletelyDifferentPassword9",
      },
      {
        db: mockDb.db,
        hashPassword,
        validateAuthConfig: vi.fn(),
      }
    );

    expect(result.status).toBe("already_exists");
    expect(hashPassword).not.toHaveBeenCalled();
    expect(mockDb.spies.userCreate).not.toHaveBeenCalled();
    expect(mockDb.spies.accountCreate).not.toHaveBeenCalled();
    expect(mockDb.accounts[0]?.password).toBe("original-scrypt-hash");
  });

  it.each(["STAFF", "MANAGER"] as const)(
    "rejects an existing %s user without promoting role or modifying accounts",
    async (existingRole) => {
      const mockDb = createInMemoryMockDb({
        users: [
          {
            id: "usr_non_admin",
            name: "Existing Employee",
            email: "employee@company.com",
            role: existingRole,
            isActive: true,
          },
        ],
        accounts: [
          {
            id: "acc_non_admin",
            userId: "usr_non_admin",
            providerId: "credential",
            accountId: "usr_non_admin",
            password: "employee-password-hash",
          },
        ],
      });
      const hashPassword = vi.fn();

      await expect(
        bootstrapInitialAdmin(
          {
            email: "employee@company.com",
            password: "StrongPassword1",
          },
          {
            db: mockDb.db,
            hashPassword,
            validateAuthConfig: vi.fn(),
          }
        )
      ).rejects.toMatchObject({
        name: "AdminBootstrapError",
        code: "NON_ADMIN_USER_EXISTS",
      });

      expect(mockDb.users[0]?.role).toBe(existingRole);
      expect(mockDb.accounts[0]?.password).toBe("employee-password-hash");
      expect(mockDb.accounts).toHaveLength(1);
      expect(hashPassword).not.toHaveBeenCalled();
      expect(mockDb.spies.userCreate).not.toHaveBeenCalled();
      expect(mockDb.spies.accountCreate).not.toHaveBeenCalled();
    }
  );

  it("prevents accidental role escalation even if an untrusted role field is supplied", async () => {
    const mockDb = createInMemoryMockDb();
    const hashPassword = vi.fn(async () => "hashed");

    const untrustedPayload = {
      email: "admin@company.com",
      password: "StrongPassword1",
      role: "STAFF",
    } as unknown as Parameters<typeof bootstrapInitialAdmin>[0];

    const result = await bootstrapInitialAdmin(untrustedPayload, {
      db: mockDb.db,
      hashPassword,
      validateAuthConfig: vi.fn(),
    });

    expect(result.user.role).toBe("ADMIN");
    expect(mockDb.users[0]?.role).toBe("ADMIN");
  });

  it("rejects invalid credentials without touching the database or leaking raw passwords", async () => {
    const mockDb = createInMemoryMockDb();
    const hashPassword = vi.fn();
    const validateAuthConfig = vi.fn();
    const rawWeakSecret = "weakpass_secret_no_digits";

    let capturedError: unknown;
    try {
      await bootstrapInitialAdmin(
        {
          name: "A",
          email: "not-an-email",
          password: rawWeakSecret,
        },
        {
          db: mockDb.db,
          hashPassword,
          validateAuthConfig,
        }
      );
    } catch (error) {
      capturedError = error;
    }

    expect(capturedError).toBeInstanceOf(AdminBootstrapError);
    expect((capturedError as AdminBootstrapError).code).toBe("INVALID_INPUT");
    expect((capturedError as AdminBootstrapError).message).not.toContain(rawWeakSecret);
    expect(validateAuthConfig).not.toHaveBeenCalled();
    expect(hashPassword).not.toHaveBeenCalled();
    expect(mockDb.db.$transaction).not.toHaveBeenCalled();
  });

  it("handles concurrent P2002 duplicate-email conflict when an ADMIN wins the race", async () => {
    const winnerAdmin: AdminBootstrapUserRecord = {
      id: "usr_race_admin",
      name: "System Administrator",
      email: "admin@company.com",
      role: "ADMIN",
      isActive: true,
    };

    const findFirst = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(winnerAdmin);

    const db: AdminBootstrapDbClient = {
      user: {
        findFirst,
        create: vi.fn(),
      },
      $transaction: vi.fn(async (fn) => {
        return await fn({
          user: {
            findFirst,
            create: vi.fn(async () => {
              throw Object.assign(new Error("Unique constraint failed"), {
                code: "P2002",
              });
            }),
          },
          account: {
            create: vi.fn(),
          },
        });
      }),
    };

    const result = await bootstrapInitialAdmin(
      {
        email: "admin@company.com",
        password: "StrongPassword1",
      },
      {
        db,
        hashPassword: vi.fn(async () => "hashed"),
        validateAuthConfig: vi.fn(),
      }
    );

    expect(result).toEqual({
      status: "already_exists",
      user: winnerAdmin,
    });
  });

  it("rejects concurrent P2002 duplicate-email conflict when a non-ADMIN owns the email", async () => {
    const existingStaff: AdminBootstrapUserRecord = {
      id: "usr_race_staff",
      name: "Staff User",
      email: "staff@company.com",
      role: "STAFF",
      isActive: true,
    };

    const findFirst = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingStaff);

    const db: AdminBootstrapDbClient = {
      user: {
        findFirst,
        create: vi.fn(),
      },
      $transaction: vi.fn(async (fn) => {
        return await fn({
          user: {
            findFirst,
            create: vi.fn(async () => {
              throw Object.assign(new Error("Unique constraint failed"), {
                code: "P2002",
              });
            }),
          },
          account: {
            create: vi.fn(),
          },
        });
      }),
    };

    await expect(
      bootstrapInitialAdmin(
        {
          email: "staff@company.com",
          password: "StrongPassword1",
        },
        {
          db,
          hashPassword: vi.fn(async () => "hashed"),
          validateAuthConfig: vi.fn(),
        }
      )
    ).rejects.toMatchObject({
      code: "NON_ADMIN_USER_EXISTS",
    });
  });

  it("throws DUPLICATE_EMAIL when P2002 occurs without a resolvable record", async () => {
    const findFirst = vi.fn().mockResolvedValue(null);

    const db: AdminBootstrapDbClient = {
      user: {
        findFirst,
        create: vi.fn(),
      },
      $transaction: vi.fn(async (fn) => {
        return await fn({
          user: {
            findFirst,
            create: vi.fn(async () => {
              throw Object.assign(new Error("Unique constraint failed"), {
                code: "P2002",
              });
            }),
          },
          account: {
            create: vi.fn(),
          },
        });
      }),
    };

    await expect(
      bootstrapInitialAdmin(
        {
          email: "admin@company.com",
          password: "StrongPassword1",
        },
        {
          db,
          hashPassword: vi.fn(async () => "hashed"),
          validateAuthConfig: vi.fn(),
        }
      )
    ).rejects.toMatchObject({
      code: "DUPLICATE_EMAIL",
    });
  });
});
