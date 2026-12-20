import { describe, it, expect, beforeEach, vi } from 'vitest';

// The upload code and the route gates load each other's files, so one careless import makes a loop: a file then reads
// another's value before it exists, and the server (or a script) crashes as it starts. It happened when the Leaderboard
// photo gate imported the photo service (ADR 0038, "As built"): anything loading privateUploads.service first broke, while
// the app itself, which loads its files in another order, looked fine. So each file is loaded here first, on its own.

const LOADED_FIRST: Record<string, () => Promise<object>> = {
  'services/privateUploads.service': () => import('../../services/privateUploads.service.js'),
  'services/profilePhoto.service': () => import('../../services/profilePhoto.service.js'),
  'services/boardPhotos.service': () => import('../../services/boardPhotos.service.js'),
  'services/facilityAttachments.service': () => import('../../services/facilityAttachments.service.js'),
  'services/guideStepImages.service': () => import('../../services/guideStepImages.service.js'),
  'services/purchasePhotos.service': () => import('../../services/purchasePhotos.service.js'),
  'services/purchaseReceipts.service': () => import('../../services/purchaseReceipts.service.js'),
  'services/speechClips.service': () => import('../../services/speechClips.service.js'),
  'services/staffNoticeAttachments.service': () => import('../../services/staffNoticeAttachments.service.js'),
  'middlewares/teamAccess.middleware': () => import('../../middlewares/teamAccess.middleware.js'),
  'routes/upload.routes': () => import('../../routes/upload.routes.js'),
};

beforeEach(() => { vi.resetModules(); }); // nothing loaded yet, as in a script that starts with this file

describe('Uploads — no import loop', () => {
  it('loads each upload file and the access gates on their own, whichever comes first', async () => {
    const broken: string[] = [];
    for (const [file, load] of Object.entries(LOADED_FIRST)) {
      vi.resetModules();
      await load().catch((e: unknown) => { broken.push(`${file}: ${String(e)}`); });
    }
    expect(broken, 'An import loop: move what the gate needs into a file with no upload imports').toEqual([]);
  }, 60_000);

  it('gives the photo size limit its real value (5 MB) when the private upload code is loaded first', async () => {
    await import('../../services/privateUploads.service.js');
    const { MAX_PROFILE_PHOTO_BYTES } = await import('../../services/profilePhoto.service.js');
    expect(MAX_PROFILE_PHOTO_BYTES).toBe(5 * 1024 * 1024);
  }, 60_000);
});
