import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Token vault encryption: AES-256-GCM.
 *
 * - AES-256: industry-standard symmetric encryption with a 32-byte key (ENCRYPTION_KEY).
 * - GCM mode: also produces an "auth tag", so any tampering with the ciphertext is detected.
 * - A fresh random 12-byte IV (nonce) per encryption: the same token encrypts differently each time.
 *
 * Stored format:  v1:<iv base64>:<tag base64>:<ciphertext base64>
 * The "v1" prefix lets us rotate to a new key or algorithm later without breaking old rows.
 */

const ALGO = "aes-256-gcm";

function getKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) throw new Error("ENCRYPTION_KEY is not set");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("ENCRYPTION_KEY must be 32 bytes (base64-encoded)");
  return key;
}

export function encryptJson(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"), ciphertext.toString("base64")].join(":");
}

export function decryptJson<T>(payload: string): T {
  const [version, ivB64, tagB64, dataB64] = payload.split(":");
  if (version !== "v1" || !ivB64 || !tagB64 || !dataB64) throw new Error("Unknown vault payload format");
  const decipher = createDecipheriv(ALGO, getKey(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const plaintext = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]);
  return JSON.parse(plaintext.toString("utf8")) as T;
}
