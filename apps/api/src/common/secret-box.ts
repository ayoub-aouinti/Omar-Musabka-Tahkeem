import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Reversible encryption for the two secrets on a judge's card, so an organiser
 * can open, reprint or download a card after it was issued.
 *
 * Sign-in still goes through the SHA-256 hashes; these ciphertexts exist only
 * to show the card again. The key is derived from `JWT_SECRET`, which lives in
 * the server's environment and never in the database — a database dump alone
 * therefore still cannot be turned into working cards. AES-256-GCM, with a
 * fresh nonce per value; the stored form is `nonce.tag.ciphertext` (base64url).
 */
function key(): Buffer {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not set");
  return createHash("sha256").update(`judge-card:${secret}`).digest();
}

export function seal(plain: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), nonce);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [nonce, cipher.getAuthTag(), body]
    .map((part) => part.toString("base64url"))
    .join(".");
}

/** Returns null when the value is missing, tampered with, or the key changed. */
export function open(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  try {
    const [nonce, tag, body] = sealed
      .split(".")
      .map((part) => Buffer.from(part, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", key(), nonce);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
