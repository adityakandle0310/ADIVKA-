export interface UploadFileInput {
  mimetype: string;
  buffer: Buffer;
  size: number;
}

export const MAX_PROPERTY_IMAGE_BYTES = 8 * 1024 * 1024;

const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function validatePropertyImage(file: UploadFileInput): void {
  if (file.size < 12 || file.size > MAX_PROPERTY_IMAGE_BYTES || file.buffer.length !== file.size) {
    throw new Error("Images must be no larger than 8 MB.");
  }
  const jpeg =
    file.mimetype === "image/jpeg" &&
    file.buffer[0] === 0xff &&
    file.buffer[1] === 0xd8 &&
    file.buffer[2] === 0xff;
  const png = file.mimetype === "image/png" && file.buffer.subarray(0, 8).equals(pngSignature);
  const webp =
    file.mimetype === "image/webp" &&
    file.buffer.toString("ascii", 0, 4) === "RIFF" &&
    file.buffer.toString("ascii", 8, 12) === "WEBP";
  if (!jpeg && !png && !webp) throw new Error("Upload a valid JPEG, PNG, or WebP image.");
}
