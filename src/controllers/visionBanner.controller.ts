import type { Request, Response } from 'express';
import { currentVisionBanner, removeVisionBanner, setVisionBanner } from '../services/visionBanner.service.js';

// The vision banner photo (Settings → Company → Our culture; ADR 0077). The gates are on the routes.

/** PUT /api/settings/vision-banner — one photo under "photo" (photoUpload). */
export async function putVisionBanner(req: Request, res: Response): Promise<void> {
  if (!req.file) { res.status(400).json({ message: 'Choose a photo' }); return; }
  const imageId = await setVisionBanner(req.file.mimetype, req.file.buffer);
  res.json({ imageId });
}

/** DELETE /api/settings/vision-banner — 200 whether or not there was one. */
export async function deleteVisionBanner(_req: Request, res: Response): Promise<void> {
  await removeVisionBanner();
  res.json({ ok: true });
}

/** GET /api/settings/vision-banner/:imageId — the current photo only; its id is its version, so it is cached for good. */
export async function getVisionBanner(req: Request, res: Response): Promise<void> {
  const image = await currentVisionBanner(req.params.imageId);
  if (!image) { res.status(404).json({ message: 'Photo not found' }); return; }
  res.setHeader('Content-Type', image.mimeType);
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(image.data);
}
