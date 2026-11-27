import type { Request, Response } from 'express';
import { z } from 'zod';
import { MAX_MESSAGE_LENGTH, MAX_PLACEHOLDERS, MAX_REQUEST_LENGTH, WriteError, writeMessage } from '../services/messageWrite/index.js';

// Settings → Message templates → Write with AI. Returns a suggestion only — saves nothing.

const bodySchema = z.object({
  request: z.string().trim().min(1, 'Say what the message should say.').max(MAX_REQUEST_LENGTH, 'Keep the request short.'),
  language: z.enum(['en', 'zh']),
  current: z.string().max(MAX_MESSAGE_LENGTH, 'That message is too long.').default(''),
  allowed: z.array(z.string().regex(/^\{\{\s*[\w.]+\s*\}\}$/, 'Not a placeholder.')).max(MAX_PLACEHOLDERS).default([]),
  templateName: z.string().max(100).optional(),
});

export async function writeMessageHandler(req: Request, res: Response): Promise<void> {
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.errors[0]?.message ?? 'Validation error' }); return; }
  try {
    const { request, language, current, allowed, templateName } = parsed.data;
    res.json({ text: await writeMessage({ request, language, current: current ?? '', allowed: allowed ?? [], templateName }, req.user!.id) });
  } catch (e) {
    if (e instanceof WriteError) { res.status(422).json({ message: e.message }); return; }
    throw e;
  }
}
