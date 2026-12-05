import { rateLimit } from "express-rate-limit";

export const loginRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,

    limit: 5,

    standardHeaders: "draft-8",
    legacyHeaders: false,

    skipSuccessfulRequests: true,

    message: {
        message: "Trop de tentatives de connexion. Réessayez dans 15 minutes."
    }
});

export const guestJoinRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        message: "Trop de demandes d'accès invité. Réessayez plus tard."
    }
});
