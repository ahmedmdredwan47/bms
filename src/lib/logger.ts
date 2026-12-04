import "server-only";

export type LogLevel = "info" | "warn" | "error";

export function logEvent(
  level: LogLevel,
  context: string,
  message: string,
  meta?: Record<string, unknown>
): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    context,
    message,
    ...(meta ? { meta } : {}),
  };

  if (process.env.NODE_ENV === "production") {
    const serialized = JSON.stringify(entry);
    if (level === "error") {
      console.error(serialized);
    } else if (level === "warn") {
      console.warn(serialized);
    } else {
      console.info(serialized);
    }
    return;
  }

  const prefix = `[${context}] ${message}`;
  if (level === "error") {
    console.error(prefix, meta ?? "");
  } else if (level === "warn") {
    console.warn(prefix, meta ?? "");
  } else {
    console.info(prefix, meta ?? "");
  }
}
