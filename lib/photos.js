// Every upload is turned the right way up (EXIF), resized and saved as WebP:
// a large version (max 1600 px) for the recipe page and a thumb for the list.
import sharp from "sharp";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { PHOTO_DIR } from "./db.js";

export async function savePhoto(buffer) {
  // Name by content, so the same photo is stored once.
  const id = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 24);
  const base = sharp(buffer, { failOn: "none" }).rotate();
  await base.clone()
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(path.join(PHOTO_DIR, `${id}.webp`));
  await base.clone()
    .resize({ width: 640, height: 640, fit: "cover", position: "attention" })
    .webp({ quality: 72 })
    .toFile(path.join(PHOTO_DIR, `${id}-thumb.webp`));
  return id;
}

/** Smaller JPEG for sending a photographed recipe to the AI. */
export async function photoForAi(buffer) {
  const out = await sharp(buffer, { failOn: "none" })
    .rotate()
    .resize({ width: 1568, height: 1568, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
  return out.toString("base64");
}

export async function removePhoto(id, stillUsed) {
  if (!id || stillUsed) return;
  for (const f of [`${id}.webp`, `${id}-thumb.webp`]) {
    await fs.rm(path.join(PHOTO_DIR, f), { force: true });
  }
}
