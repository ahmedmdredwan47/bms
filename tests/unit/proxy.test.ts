import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

describe("Next.js 16 Proxy route protection", () => {
  it("redirects unauthenticated visitors on protected routes to /sign-in with callbackUrl", () => {
    const req = new NextRequest("http://localhost:3000/settings?tab=team");
    const res = proxy(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/sign-in?callbackUrl=%2Fsettings%3Ftab%3Dteam"
    );
  });

  it("redirects unauthenticated root requests to /sign-in", () => {
    const req = new NextRequest("http://localhost:3000/");
    const res = proxy(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/sign-in");
  });

  it("allows unauthenticated requests to /sign-in and /sign-up", () => {
    const signInRes = proxy(new NextRequest("http://localhost:3000/sign-in"));
    const signUpRes = proxy(new NextRequest("http://localhost:3000/sign-up"));

    expect(signInRes.status).toBe(200);
    expect(signUpRes.status).toBe(200);
  });

  it("allows protected requests through when Better Auth session cookie is present", () => {
    const req = new NextRequest("http://localhost:3000/profile", {
      headers: {
        cookie: "better-auth.session_token=test-session-token",
      },
    });
    const res = proxy(req);

    expect(res.status).toBe(200);
  });
});
