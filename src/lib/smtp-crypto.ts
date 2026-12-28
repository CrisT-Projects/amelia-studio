import crypto from "crypto";

const CIPHER_PREFIX = "v1";

function deriveEncryptionKey(): Buffer {
  const masterSecret =
    process.env.SMTP_ENCRYPTION_KEY?.trim() ||
    process.env.REMINDER_RPC_SECRET?.trim() ||
    process.env.VAPID_PRIVATE_KEY?.trim();

  if (!masterSecret) {
    throw new Error(
      "No hay llave secreta configurada en el servidor para cifrar la contraseña SMTP."
    );
  }

  return crypto
    .createHash("sha256")
    .update(`amelia-studio-smtp-v1:${masterSecret}`)
    .digest();
}

/**
 * Encrypts an SMTP app password using AES-256-GCM before persisting to `private.smtp_settings`.
 */
export function encryptSmtpPassword(plainPassword: string): string {
  const cleaned = plainPassword.replace(/\s+/g, "").trim();
  if (!cleaned) {
    throw new Error("La contraseña de aplicación no puede estar vacía.");
  }

  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(cleaned, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    CIPHER_PREFIX,
    iv.toString("base64"),
    tag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

/**
 * Decrypts an AES-256-GCM encrypted SMTP password strictly on the server for Nodemailer dispatch.
 */
export function decryptSmtpPassword(payload: string): string | null {
  if (!payload || !payload.startsWith(`${CIPHER_PREFIX}:`)) {
    return null;
  }

  try {
    const parts = payload.split(":");
    if (parts.length !== 4) return null;
    const [, ivB64, tagB64, dataB64] = parts;
    const key = deriveEncryptionKey();
    const iv = Buffer.from(ivB64, "base64");
    const tag = Buffer.from(tagB64, "base64");
    const ciphertext = Buffer.from(dataB64, "base64");

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch (err) {
    console.error("[AMELIA SMTP Crypto] No se pudo descifrar la contraseña SMTP:", err);
    return null;
  }
}
