import "server-only";

import { getServerEnv } from "@/lib/env";
import { logEvent } from "@/lib/logger";

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export function isEmailDeliveryConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

/**
 * Sends a transactional email via Resend when RESEND_API_KEY and EMAIL_FROM are configured.
 * In development/test without credentials, logs a safe notification without failing.
 * In production without credentials, throws an explicit configuration error.
 */
export async function sendTransactionalEmail(input: SendEmailInput): Promise<void> {
  const env = getServerEnv();

  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    if (env.NODE_ENV === "production") {
      logEvent("error", "email", "Transactional email provider is not configured", {
        recipientDomain: input.to.split("@")[1] ?? "unknown",
        subject: input.subject,
      });
      throw new Error(
        "Email delivery is not configured. Set RESEND_API_KEY and EMAIL_FROM."
      );
    }

    logEvent("info", "email/dev-preview", `Skipped live email send (${input.subject})`, {
      to: input.to,
      previewText: input.text,
    });
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [input.to],
      subject: input.subject,
      text: input.text,
      html: input.html,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    logEvent("error", "email", "Resend API rejected transactional email", {
      status: response.status,
      reason: errorBody.slice(0, 200),
    });
    throw new Error(`Failed to send transactional email (${response.status}).`);
  }
}

export async function sendPasswordResetEmail(params: {
  to: string;
  userName?: string | null;
  resetUrl: string;
  appName: string;
}): Promise<void> {
  const greeting = params.userName ? `Hi ${params.userName},` : "Hi,";
  const subject = `Reset your ${params.appName} password`;
  const text = `${greeting}\n\nWe received a request to reset your ${params.appName} password.\nOpen this link to choose a new password:\n${params.resetUrl}\n\nIf you did not request this, you can safely ignore this email.`;
  const html = `<p>${greeting}</p><p>We received a request to reset your <strong>${params.appName}</strong> password.</p><p><a href="${params.resetUrl}">Reset your password</a></p><p>If you did not request this, you can safely ignore this email.</p>`;

  await sendTransactionalEmail({
    to: params.to,
    subject,
    text,
    html,
  });
}
