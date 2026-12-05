import dotenv from "dotenv";

dotenv.config();

const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret) {
    throw new Error("La variable JWT_SECRET est obligatoire");
}

const nodeEnv = process.env.NODE_ENV || "development";
const port = Number(process.env.PORT) || 4000;

export function parseCorsOrigins(
    rawCorsOrigin: string | undefined,
    currentEnv: string = nodeEnv
): string[] {
    const trimmed = rawCorsOrigin?.trim();

    if (!trimmed) {
        if (currentEnv === "production") {
            throw new Error(
                "La variable CORS_ORIGIN est obligatoire en production"
            );
        }
        return ["http://localhost:5173"];
    }

    const origins = trimmed
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item.length > 0);

    if (origins.length === 0) {
        throw new Error("CORS_ORIGIN ne peut pas être vide");
    }

    return origins.map((origin) => {
        if (origin === "*" || origin.includes("*")) {
            throw new Error(
                "CORS_ORIGIN ne peut pas contenir de wildcard (*)"
            );
        }

        let parsed: URL;
        try {
            parsed = new URL(origin);
        } catch {
            throw new Error(`Origine CORS invalide : ${origin}`);
        }

        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            throw new Error(
                `Protocole CORS non supporté pour : ${origin}`
            );
        }

        return parsed.origin;
    });
}

export function parseOptionalHttpUrl(
    rawUrl: string | undefined,
    fallback: string
): string {
    const trimmed = rawUrl?.trim();
    if (!trimmed) {
        return fallback.replace(/\/+$/, "");
    }

    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error(`URL invalide : ${trimmed}`);
    }

    return trimmed.replace(/\/+$/, "");
}

export interface SmtpEnvConfig {
    host?: string | undefined;
    port?: number | undefined;
    user?: string | undefined;
    pass?: string | undefined;
    from?: string | undefined;
    appUrl?: string | undefined;
}

export function validateSmtpConfig(config: SmtpEnvConfig): void {
    const missing: string[] = [];

    if (!config.host || config.host.trim() === "" || config.host.toLowerCase() === "localhost") {
        missing.push("SMTP_HOST (une adresse de serveur SMTP réelle est requise, 'localhost' n'est pas autorisé en production)");
    }
    if (!config.port || isNaN(config.port)) {
        missing.push("SMTP_PORT");
    }
    if (!config.user || config.user.trim() === "") {
        missing.push("SMTP_USER");
    }
    if (!config.pass || config.pass.trim() === "") {
        missing.push("SMTP_PASS");
    }
    if (!config.from || config.from.trim() === "") {
        missing.push("EMAIL_FROM");
    }
    if (!config.appUrl || config.appUrl.trim() === "" || config.appUrl.includes("localhost")) {
        missing.push("APP_URL (une URL publique absolue est requise, 'localhost' n'est pas autorisé en production)");
    }

    if (missing.length > 0) {
        throw new Error(
            `Configuration SMTP / APP_URL de production incomplète ou invalide :\n- ${missing.join("\n- ")}`
        );
    }
}

// En production, échec explicite immédiat au démarrage si la configuration est incomplète
if (nodeEnv === "production") {
    validateSmtpConfig({
        host: process.env.SMTP_HOST,
        port: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined,
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
        from: process.env.EMAIL_FROM,
        appUrl: process.env.APP_URL
    });
}

export const env = {
    nodeEnv,
    port,
    corsOrigins: parseCorsOrigins(process.env.CORS_ORIGIN, nodeEnv),
    apiPublicUrl: parseOptionalHttpUrl(
        process.env.API_PUBLIC_URL,
        `http://localhost:${port}`
    ),
    dbHost: process.env.DB_HOST || "localhost",
    dbPort: Number(process.env.DB_PORT) || 3306,
    dbName: process.env.DB_NAME || "online_courses",
    dbUser: process.env.DB_USER || "root",
    dbPass: process.env.DB_PASS || "",
    dbSsl: process.env.DB_SSL === "true",
    dbSslCa: process.env.DB_SSL_CA?.trim() || undefined,
    dbPoolMax: Number(process.env.DB_POOL_MAX) || 10,
    dbPoolMin: Number(process.env.DB_POOL_MIN) || 0,
    dbPoolAcquireMs: Number(process.env.DB_POOL_ACQUIRE_MS) || 30000,
    dbPoolIdleMs: Number(process.env.DB_POOL_IDLE_MS) || 10000,
    jwtSecret,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || "15m",
    refreshTokenExpiresDays:
        Number(process.env.JWT_REFRESH_EXPIRES_DAYS) || 7,
    smtpHost: process.env.SMTP_HOST || (nodeEnv === "production" ? "" : "localhost"),
    smtpPort: Number(process.env.SMTP_PORT) || 587,
    smtpUser: process.env.SMTP_USER || "",
    smtpPass: process.env.SMTP_PASS || "",
    emailFrom: process.env.EMAIL_FROM || "no-reply@example.com",
    appUrl: (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, ""),
    livekitUrl: process.env.LIVEKIT_URL?.trim() || "",
    livekitApiKey: process.env.LIVEKIT_API_KEY?.trim() || "",
    livekitApiSecret: process.env.LIVEKIT_API_SECRET?.trim() || ""
};
