// Request limits per address. They are generous: a table of players loading maps and
// sounds stays far below them, a flood does not. The computer DM Board runs on is exempt.
import type { Request } from "express";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { isLoopbackAddress } from "./platform";

const forwarded = (req: Request) => Boolean(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || req.headers.forwarded);
const own = (req: Request) => isLoopbackAddress(req.socket.remoteAddress) && !forwarded(req);
const key = (req: Request) => ipKeyGenerator(req.socket.remoteAddress ?? "unknown");
const limiter = (limit: number, message: string) => rateLimit({
  windowMs: 60_000, limit, standardHeaders: "draft-7", legacyHeaders: false,
  keyGenerator: key, skip: own, message: { message }, validate: false,
});

/** Everything the server answers: 3000 requests a minute from one address. */
export const requestLimit = limiter(3000, "Too many requests. Wait a minute and try again.");
/** Entering an access code: 30 tries a minute, on top of the lock after eight wrong codes. */
export const signInLimit = limiter(30, "Too many attempts. Wait a minute and try again.");
