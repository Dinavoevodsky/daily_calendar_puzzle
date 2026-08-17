import { timingSafeEqual } from "crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { fromError } from "zod-validation-error";
import { config } from "./config";

/** Wraps an async handler so rejected promises reach the error middleware. */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

/** An error carrying the HTTP status the client should see. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** Parse a request body, turning validation failures into a 400 with details. */
export function parseBody<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(400, fromError(result.error).toString(), result.error.flatten());
  }
  return result.data;
}

/** Compares secrets without leaking their contents through timing. */
function constantTimeEquals(provided: string, expected: string): boolean {
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/**
 * Admin API guard. The token comes from ADMIN_TOKEN; outside production a known
 * development token is used so the admin UI works on a fresh checkout. In
 * production an unset token locks the admin API rather than opening it.
 */
export const requireAdmin: RequestHandler = (req, res, next) => {
  const expected = config.adminToken;
  if (!expected) {
    res.status(503).json({
      message: "Admin API is disabled: set ADMIN_TOKEN to enable it",
    });
    return;
  }

  const header = req.get("x-admin-token") ?? "";
  const bearer = (req.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const provided = header || bearer;

  if (!constantTimeEquals(provided, expected)) {
    res.status(401).json({ message: "Invalid or missing admin token" });
    return;
  }
  next();
};
