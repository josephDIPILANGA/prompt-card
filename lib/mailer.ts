import nodemailer from "nodemailer";

type SendVerificationEmailInput = {
  email: string;
  token: string;
  username?: string;
};

function getBaseUrl() {
  const raw = process.env.NEXT_PUBLIC_APP_URL ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

function getTransporter() {
  const host = process.env.EMAIL_HOST;
  const port = Number(process.env.EMAIL_PORT ?? 587);
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;

  if (!host || !user || !pass || Number.isNaN(port)) {
    throw new Error("Missing SMTP config (EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_PASS).");
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

export async function sendVerificationEmail({ email, token, username }: SendVerificationEmailInput) {
  const senderEmail = process.env.EMAIL_FROM;
  if (!senderEmail) {
    throw new Error("EMAIL_FROM is missing.");
  }

  const verifyLink = `${getBaseUrl()}/api/verify?token=${encodeURIComponent(token)}`;
  const greeting = username ? `Salut ${username},` : "Salut,";
  const transporter = getTransporter();

  const info = await transporter.sendMail({
    from: `"Prompt Battle" <${senderEmail}>`,
    to: email,
    subject: "Confirme ton email - Prompt Battle",
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #111827;">
        <p>${greeting}</p>
        <p>Merci pour ton inscription.</p>
        <p>Pour activer ton compte, clique ici :</p>
        <p><a href="${verifyLink}" style="color:#2563eb;">Confirmer mon email</a></p>
        <p style="font-size:12px; color:#6b7280;">Si tu n'es pas à l'origine de cette demande, ignore ce message.</p>
      </div>
    `,
  });

  return info.messageId;
}
