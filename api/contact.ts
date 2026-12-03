import { Resend } from "resend";

// Contact form: clean the submission before it is emailed
const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

const buildContactEmail = (body: any): { error: string } | { subject: string; html: string; text: string; replyTo: string } => {
  const clean = (v: unknown, max: number) =>
    (typeof v === "string" ? v : "")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "") // control characters
      .trim()
      .slice(0, max);
  const name = clean(body?.name, 100).replace(/[\r\n]+/g, " ");
  const email = clean(body?.email, 254);
  const message = clean(body?.message, 5000);

  if (!EMAIL_RE.test(email)) return { error: "Please enter a valid email address." };
  if (!message) return { error: "Please enter a message." };

  return {
    subject: `Contact Form: ${name || "New Submission"}`,
    replyTo: email,
    html: `
        <h1>New Contact Form Submission</h1>
        <p><strong>Name:</strong> ${name ? escapeHtml(name) : "Not provided"}</p>
        <p><strong>Email:</strong> ${escapeHtml(email)}</p>
        <p><strong>Message:</strong></p>
        <p style="white-space: pre-wrap">${escapeHtml(message)}</p>
      `,
    text: `Name: ${name || "Not provided"}\nEmail: ${email}\n\nMessage:\n${message}`,
  };
};

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    return res.status(500).json({ error: 'Email service not configured' });
  }

  // Honeypot check
  if (req.body?.website) {
    return res.status(200).json({ success: true, data: { id: "bot" } });
  }

  const built = buildContactEmail(req.body);
  if ("error" in built) return res.status(400).json({ error: built.error });

  const resend = new Resend(resendKey);

  try {
    const { data, error } = await resend.emails.send({
      from: "Half Dozen Contact <info@halfdozen.ca>",
      to: ["info@halfdozen.ca"],
      subject: built.subject,
      replyTo: built.replyTo,
      html: built.html,
      text: built.text,
    });

    if (error) {
      console.error("Resend error details:", error);
      return res.status(500).json({ 
        error: 'Failed to send email',
        details: error.message || "Unknown Resend error"
      });
    }

    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
}
