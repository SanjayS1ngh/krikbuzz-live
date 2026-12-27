import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { config } from '../config.js';
import { normaliseEmail } from './email.js';

// Stops password guessing and mass signups. Kept generous on purpose: many fans on
// one mobile network or college Wi-Fi share a single address.
// Counted in this process's memory, so with two servers each keeps its own count.

const WINDOW_MS = 15 * 60_000;

// Railway's edge sets X-Real-IP itself on every request. Without it (on a laptop), the
// connection's own address. ipKeyGenerator treats one home's IPv6 addresses as one.
const address = (req) => ipKeyGenerator(req.get('x-real-ip') || req.ip);

function limiter(options) {
  return rateLimit({
    windowMs: WINDOW_MS,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(req, res) {
      const retryAfter = Math.max(Math.ceil((req.rateLimit.resetTime - Date.now()) / 1000), 1);
      res.set('Retry-After', String(retryAfter));
      res.status(429).json({
        error: `Too many tries. Please wait ${Math.ceil(retryAfter / 60)} min and try again`, code: 'rate-limited', retryAfter,
      });
    },
    ...options,
  });
}

export const alertLimit = limiter({ limit: 200, keyGenerator: address });
export const signupLimit = limiter({ limit: config.signupLimit, keyGenerator: address });

// Only failed logins count. First per account, then for one address trying many accounts.
export const loginLimits = [
  limiter({
    limit: config.loginFails,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${address(req)} ${normaliseEmail(req.body?.email)}`,
  }),
  limiter({ limit: config.loginFailsPerAddress, skipSuccessfulRequests: true, keyGenerator: address }),
];
