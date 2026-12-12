import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/lib/env";
import { UserError } from "@/lib/errors";
import { supabaseAdmin } from "@/lib/supabase/server";

const MAX_BYTES = 4 * 1024 * 1024;

/** Detect the real image type from its first bytes; never trust the browser's MIME type or file name. */
function sniff(b: Uint8Array): { ext: string; mime: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: "png", mime: "image/png" };
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return { ext: "webp", mime: "image/webp" };
  return null;
}

/**
 * Stores an uploaded image and returns its public URL.
 * Production: Supabase Storage bucket "media". Local development without Supabase: public/uploads.
 */
export async function storeImage(file: File, folder: string): Promise<string> {
  if (file.size === 0) throw new UserError("That file is empty.", "empty", 400);
  if (file.size > MAX_BYTES) throw new UserError("Images must be 4 MB or smaller.", "too_large", 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) throw new UserError("Upload a JPEG, PNG or WebP image.", "bad_type", 400);
  const key = `${folder.replace(/[^a-z0-9/-]/gi, "")}/${randomUUID()}.${kind.ext}`;
  if (env.supabase.configured && env.supabase.serviceRoleKey) {
    const sb = supabaseAdmin();
    const { error } = await sb.storage.from("media").upload(key, bytes, { contentType: kind.mime, cacheControl: "31536000", upsert: false });
    if (error) throw new Error(`Storage upload failed: ${error.message}`);
    return sb.storage.from("media").getPublicUrl(key).data.publicUrl;
  }
  if (env.devAuthEnabled) {
    const dest = path.join(process.cwd(), "public", "uploads", key);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, bytes);
    return `/uploads/${key}`;
  }
  throw new UserError("Image uploads aren't configured yet. Set the Supabase keys to enable them.", "storage_not_configured", 503);
}
