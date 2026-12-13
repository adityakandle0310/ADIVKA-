import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { v2 as cloudinary } from "cloudinary";
import { env } from "../config/env.js";
import type { UploadFileInput } from "./image-validation.js";

export interface UploadedPropertyImage {
  secureUrl: string;
  publicId: string;
}

@Injectable()
export class CloudinaryService {
  get isConfigured(): boolean {
    return Boolean(
      env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET,
    );
  }

  async uploadPropertyImage(
    file: UploadFileInput,
    propertyId: string,
  ): Promise<UploadedPropertyImage> {
    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
      throw new ServiceUnavailableException(
        "Property image uploads are unavailable until Cloudinary is configured.",
      );
    }
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          resource_type: "image",
          folder: `adivka/properties/${propertyId}`,
          allowed_formats: ["jpg", "jpeg", "png", "webp"],
          overwrite: false,
          unique_filename: true,
          use_filename: false,
          transformation: [
            { width: 2400, height: 1800, crop: "limit", quality: "auto", fetch_format: "auto" },
          ],
        },
        (error, result) => {
          if (error || !result?.secure_url || !result.public_id) {
            reject(
              new ServiceUnavailableException("Cloudinary could not store the property image."),
            );
            return;
          }
          resolve({ secureUrl: result.secure_url, publicId: result.public_id });
        },
      );
      stream.end(file.buffer);
    });
  }

  async deleteImage(publicId: string): Promise<void> {
    if (!this.isConfigured) {
      throw new ServiceUnavailableException("Cloudinary is not configured for image deletion.");
    }
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: "image",
      invalidate: true,
    });
    if (result.result !== "ok" && result.result !== "not found") {
      throw new ServiceUnavailableException("Cloudinary could not remove the property image.");
    }
  }
}
