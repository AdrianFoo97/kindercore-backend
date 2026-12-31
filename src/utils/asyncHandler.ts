import { Request, Response, NextFunction } from 'express';

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

export function asyncHandler(fn: (req: Request, res: Response) => Promise<void>): Handler {
  return (req, res, next) => fn(req, res).catch(next);
}

/** An async middleware whose failure goes to the error handler (a 500) — Express 4 drops a rejected promise. */
export function asyncMiddleware(fn: Handler): Handler {
  return (req, res, next) => fn(req, res, next).catch(next);
}
