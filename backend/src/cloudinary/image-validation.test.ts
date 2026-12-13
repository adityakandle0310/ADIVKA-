import { describe, expect, it } from "vitest";
import { MAX_PROPERTY_IMAGE_BYTES, validatePropertyImage } from "./image-validation.js";

describe("property image validation", () => {
  it("accepts matching JPEG, PNG, and WebP signatures", () => {
    expect(() =>
      validatePropertyImage({
        mimetype: "image/jpeg",
        buffer: Buffer.from([0xff, 0xd8, 0xff, ...Array(9).fill(0)]),
        size: 12,
      }),
    ).not.toThrow();
    expect(() =>
      validatePropertyImage({
        mimetype: "image/png",
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(4).fill(0)]),
        size: 12,
      }),
    ).not.toThrow();
    expect(() =>
      validatePropertyImage({
        mimetype: "image/webp",
        buffer: Buffer.from("RIFF0000WEBPxxxx"),
        size: 16,
      }),
    ).not.toThrow();
  });

  it("rejects mismatched, malformed, and oversized image data", () => {
    expect(() =>
      validatePropertyImage({
        mimetype: "image/jpeg",
        buffer: Buffer.from("not a jpeg file"),
        size: 15,
      }),
    ).toThrow("valid JPEG");
    expect(() =>
      validatePropertyImage({
        mimetype: "image/svg+xml",
        buffer: Buffer.from("<svg></svg>"),
        size: 11,
      }),
    ).toThrow("8 MB");
    expect(() =>
      validatePropertyImage({
        mimetype: "image/png",
        buffer: Buffer.alloc(MAX_PROPERTY_IMAGE_BYTES + 1),
        size: MAX_PROPERTY_IMAGE_BYTES + 1,
      }),
    ).toThrow("8 MB");
  });
});
