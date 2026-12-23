import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import {
  MAX_REQUEST_DOCUMENT_BYTES, MAX_REQUEST_FILES, MAX_REQUEST_PHOTO_BYTES, MAX_REQUEST_VIDEO_BYTES, MAX_REQUEST_VIDEOS,
  REQUEST_DOCUMENT_TYPES, REQUEST_PHOTO_TYPES, REQUEST_VIDEO_TYPES,
} from '../../services/pointsRequestFiles.logic.js';

// The Nominate form refuses a file before it's sent (kindercore-frontend api/pointsRequestFiles.ts REQUEST_FILE_LIMITS;
// ADR 0054, BR-PTS-229), so nobody waits for a 50 MB upload only to be refused. If its limits drift from the server's, the
// form either lets through what the server refuses or refuses what it would take. This reads the form's limits from its
// source (the file imports the browser's API client, so it isn't loaded) and checks each against the server's. Skipped
// where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const FORM = path.resolve('../kindercore-frontend/src/api/pointsRequestFiles.ts');
const MB = 1024 * 1024;

/** The REQUEST_FILE_LIMITS object as written in the form's source, worked out (its comments and type casts taken off). */
function formLimits(): Record<string, unknown> {
  const body = readFileSync(FORM, 'utf8').match(/export const REQUEST_FILE_LIMITS = \{([\s\S]*?)\n\} as const;/)?.[1];
  if (!body) throw new Error('REQUEST_FILE_LIMITS not found in api/pointsRequestFiles.ts');
  const plain = body.replace(/\/\*\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/ as readonly string\[\]/g, '');
  return new Function('MB', `return {${plain}};`)(MB) as Record<string, unknown>;
}

describe.skipIf(!existsSync(FORM))('Files on a nomination — the form’s limits are the server’s', () => {
  it('has the server’s count, one video, and each kind’s size: photos and documents 10 MB, a video 50 MB', () => {
    const form = formLimits();
    expect([form.maxFiles, form.maxVideos, form.photoBytes, form.videoBytes, form.documentBytes])
      .toEqual([MAX_REQUEST_FILES, MAX_REQUEST_VIDEOS, MAX_REQUEST_PHOTO_BYTES, MAX_REQUEST_VIDEO_BYTES, MAX_REQUEST_DOCUMENT_BYTES]);
  });

  it('takes exactly the server’s photo, video and document types — PDF the only document', () => {
    const form = formLimits();
    expect(form.photoTypes).toEqual([...REQUEST_PHOTO_TYPES]);
    expect(form.videoTypes).toEqual([...REQUEST_VIDEO_TYPES]);
    expect(form.documentTypes).toEqual([...REQUEST_DOCUMENT_TYPES]);
    expect(form.documentTypes).toEqual(['application/pdf']);
  });
});
