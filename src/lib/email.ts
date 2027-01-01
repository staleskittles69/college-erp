// Sends plain text emails through Resend (https://resend.com). Needs RESEND_API_KEY and EMAIL_FROM,
// and APP_URL for the links in them. Without all three, nothing is emailed.

const SEND_TIMEOUT_MS = 5000;

/** This site's own address. Never taken from the request, which a stranger could fake to get a link to their own site. */
export function appUrl(path: string): string | null {
  const base = process.env.APP_URL?.trim();
  if (!base || !/^https?:\/\//.test(base)) return null;
  return `${base.replace(/\/+$/, "")}${path}`;
}

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && appUrl("/"));
}

/** Returns false when the email couldn't be handed over, so the caller can fall back. Never throws. */
export async function sendEmail(message: { to: string; subject: string; text: string }): Promise<boolean> {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [message.to], subject: message.subject, text: message.text }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (!response.ok) console.error("sendEmail: Resend answered", response.status);
    return response.ok;
  } catch (error) {
    console.error("sendEmail failed:", error);
    return false;
  }
}
