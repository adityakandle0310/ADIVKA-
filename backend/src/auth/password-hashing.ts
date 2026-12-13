import { argon2, randomBytes, timingSafeEqual } from "node:crypto";

const ARGON2_VERSION = 19;
const MEMORY_KIB = 65_536;
const PASSES = 3;
const PARALLELISM = 4;
const TAG_BYTES = 32;
const SALT_BYTES = 16;
const HASH_PATTERN =
  /^\$argon2id\$v=19\$m=65536,t=3,p=4\$([A-Za-z0-9+/]{22})\$([A-Za-z0-9+/]{43})$/;

function encodePhcBase64(value: Buffer): string {
  return value.toString("base64").replace(/=+$/, "");
}

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      "argon2id",
      {
        message: password,
        nonce: salt,
        parallelism: PARALLELISM,
        tagLength: TAG_BYTES,
        memory: MEMORY_KIB,
        passes: PASSES,
      },
      (error, derivedKey) => {
        if (error) reject(error);
        else resolve(derivedKey);
      },
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(password, salt);
  return `$argon2id$v=${ARGON2_VERSION}$m=${MEMORY_KIB},t=${PASSES},p=${PARALLELISM}$${encodePhcBase64(salt)}$${encodePhcBase64(hash)}`;
}

export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  const match = HASH_PATTERN.exec(encodedHash);
  if (!match) return false;

  try {
    const expected = Buffer.from(match[2], "base64");
    const actual = await derive(password, Buffer.from(match[1], "base64"));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}
