import { beforeEach, describe, expect, it, vi } from "vitest";
import { RegistrationError } from "@/services/registration.service";
import { TenantAuthorizationError } from "@/lib/auth/tenant";
import { ProfileServiceError } from "@/services/profile.service";

const registrationMocks = vi.hoisted(() => ({
  registerUserAccount: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  signInEmail: vi.fn(),
}));

const tenantMocks = vi.hoisted(() => ({
  requireApiSession: vi.fn(),
}));

const profileMocks = vi.hoisted(() => ({
  getUserProfile: vi.fn(),
  updateUserProfile: vi.fn(),
  changeUserPassword: vi.fn(),
  listUserSessions: vi.fn(),
  revokeUserSessionById: vi.fn(),
  revokeOtherUserSessions: vi.fn(),
}));

vi.mock("@/services/registration.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/registration.service")>();
  return {
    ...actual,
    registerUserAccount: registrationMocks.registerUserAccount,
  };
});

vi.mock("@/lib/auth/auth", () => ({
  getAuth: () => ({
    api: {
      signInEmail: authMocks.signInEmail,
    },
  }),
}));

vi.mock("@/lib/auth/tenant", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/tenant")>();
  return {
    ...actual,
    requireApiSession: tenantMocks.requireApiSession,
  };
});

vi.mock("@/services/profile.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/profile.service")>();
  return {
    ...actual,
    ...profileMocks,
  };
});

import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as profileGet, PATCH as profilePatch } from "@/app/api/profile/route";
import { DELETE as sessionsDelete } from "@/app/api/profile/sessions/route";

describe("Registration and profile API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("registers a new user and automatically signs them in", async () => {
    registrationMocks.registerUserAccount.mockResolvedValueOnce({
      user: {
        id: "usr_1",
        name: "Elena Vance",
        email: "elena@northstar.demo",
        role: "STAFF",
        isActive: true,
      },
      acceptedCompanyId: null,
    });
    authMocks.signInEmail.mockResolvedValueOnce({});

    const req = new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Elena Vance",
        email: "elena@northstar.demo",
        password: "StrongPassword1",
      }),
    });

    const res = await registerPost(req);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.user.email).toBe("elena@northstar.demo");
    expect(authMocks.signInEmail).toHaveBeenCalledTimes(1);
  });

  it("returns 403 when public registration is disabled without an invite", async () => {
    registrationMocks.registerUserAccount.mockRejectedValueOnce(
      new RegistrationError("SIGNUP_DISABLED", "Public registration is disabled.", 403)
    );

    const req = new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Test",
        email: "test@company.com",
        password: "StrongPassword1",
      }),
    });

    const res = await registerPost(req);
    expect(res.status).toBe(403);
    expect(authMocks.signInEmail).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated profile access with 401", async () => {
    tenantMocks.requireApiSession.mockRejectedValueOnce(
      new TenantAuthorizationError("UNAUTHORIZED", "Authentication required.", 401)
    );

    const res = await profileGet();
    expect(res.status).toBe(401);
  });

  it("updates authenticated user profile and blocks cross-user session revocation", async () => {
    tenantMocks.requireApiSession.mockResolvedValue({
      sessionId: "sess_current",
      user: { id: "usr_1", email: "elena@northstar.demo" },
    });
    profileMocks.updateUserProfile.mockResolvedValueOnce({
      id: "usr_1",
      name: "Elena Updated",
      timezone: "America/Chicago",
    });

    const patchReq = new Request("http://localhost:3000/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ name: "Elena Updated", timezone: "America/Chicago" }),
    });
    const patchRes = await profilePatch(patchReq);
    expect(patchRes.status).toBe(200);

    profileMocks.revokeUserSessionById.mockRejectedValueOnce(
      new ProfileServiceError("SESSION_NOT_FOUND", "Session not found", 404)
    );
    const delReq = new Request(
      "http://localhost:3000/api/profile/sessions?sessionId=sess_other_user",
      { method: "DELETE" }
    );
    const delRes = await sessionsDelete(delReq);
    expect(delRes.status).toBe(404);
  });
});
