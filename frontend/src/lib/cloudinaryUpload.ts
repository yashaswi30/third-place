import type { CloudinarySignatureResponse } from "@/types/api";

type CloudinaryUploadJson = {
  secure_url?: string;
  error?: { message?: string };
};

/**
 * Browser upload to Cloudinary using params from POST /api/uploads/cloudinary-signature.
 */
export async function uploadEventImageToCloudinary(
  file: File,
  sig: CloudinarySignatureResponse,
): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  form.append("api_key", sig.api_key);
  form.append("timestamp", String(sig.timestamp));
  form.append("signature", sig.signature);
  form.append("folder", sig.folder);

  const res = await fetch(sig.upload_url, {
    method: "POST",
    body: form,
  });

  const raw = await res.text();
  let data: CloudinaryUploadJson;
  try {
    data = JSON.parse(raw) as CloudinaryUploadJson;
  } catch {
    throw new Error(
      res.ok ? "Invalid response from image upload." : raw || "Image upload failed.",
    );
  }

  if (!res.ok) {
    throw new Error(data.error?.message ?? (raw || "Image upload failed."));
  }
  if (data.error?.message) {
    throw new Error(data.error.message);
  }
  if (!data.secure_url) {
    throw new Error("No image URL returned from upload.");
  }
  return data.secure_url;
}
