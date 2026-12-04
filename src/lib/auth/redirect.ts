/**
 * Sanitizes a post-authentication redirect path so only relative in-app paths
 * are accepted and open-redirect vectors (protocol-relative URLs, backslashes,
 * external origins, or control characters) fall back to "/".
 */
export function sanitizeRedirectPath(rawPath?: string | null): string {
  if (!rawPath) return "/";

  const trimmed = rawPath.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return "/";
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost" || !parsed.pathname.startsWith("/")) {
      return "/";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}
