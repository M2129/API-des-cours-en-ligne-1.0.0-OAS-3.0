import { describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { parseCorsOrigins, parseOptionalHttpUrl } from "./env.js";
import { buildSequelizeOptions } from "../database/sequelize.js";
import { createShutdownHandler } from "../server.js";

describe("Production config, pool/TLS et arrêt gracieux", () => {
    it("valide CORS_ORIGIN : exige en production, refuse *, accepte multi-origines", () => {
        expect(parseCorsOrigins(undefined, "development")).toEqual([
            "http://localhost:5173"
        ]);
        expect(() => parseCorsOrigins(undefined, "production")).toThrow();
        expect(() => parseCorsOrigins("   ", "production")).toThrow();
        expect(() => parseCorsOrigins("*", "production")).toThrow();
        expect(() =>
            parseCorsOrigins("https://app.example.com, *", "production")
        ).toThrow();
        expect(() =>
            parseCorsOrigins("not-a-url", "production")
        ).toThrow();

        expect(
            parseCorsOrigins(
                "https://app.example.com/, https://admin.example.com",
                "production"
            )
        ).toEqual(["https://app.example.com", "https://admin.example.com"]);
    });

    it("valide parseOptionalHttpUrl", () => {
        expect(parseOptionalHttpUrl(undefined, "http://localhost:4000/")).toBe(
            "http://localhost:4000"
        );
        expect(
            parseOptionalHttpUrl("https://api.example.com/", "http://localhost:4000")
        ).toBe("https://api.example.com");
    });

    it("configure le pool MySQL et TLS uniquement si activé sans désactiver rejectUnauthorized", () => {
        const noTls = buildSequelizeOptions({
            dbHost: "db.internal",
            dbPort: 3306,
            dbPoolMax: 10,
            dbPoolMin: 0,
            dbPoolAcquireMs: 30000,
            dbPoolIdleMs: 10000,
            dbSsl: false,
            dbSslCa: undefined
        } as any);

        expect(noTls.pool).toEqual({
            max: 10,
            min: 0,
            acquire: 30000,
            idle: 10000
        });
        expect(noTls.dialectOptions).toBeUndefined();

        const withTls = buildSequelizeOptions({
            dbHost: "db.internal",
            dbPort: 3306,
            dbPoolMax: 15,
            dbPoolMin: 2,
            dbPoolAcquireMs: 25000,
            dbPoolIdleMs: 5000,
            dbSsl: true,
            dbSslCa: "CERT-PEM"
        } as any);

        expect(withTls.dialectOptions).toEqual({
            ssl: {
                rejectUnauthorized: true,
                ca: "CERT-PEM"
            }
        });
    });

    it("exécute l'arrêt gracieux une seule fois et ferme serveur + DB", async () => {
        const closeMock = vi.fn((cb: (err?: Error) => void) => cb());
        const disconnectDb = vi.fn(async () => undefined);
        const exit = vi.fn();

        const shutdown = createShutdownHandler({
            getServer: () => ({ close: closeMock }) as unknown as Server,
            disconnectDb,
            exit,
            timeoutMs: 2000
        });

        await Promise.all([
            shutdown("SIGTERM", 0),
            shutdown("SIGINT", 0)
        ]);

        expect(closeMock).toHaveBeenCalledTimes(1);
        expect(disconnectDb).toHaveBeenCalledTimes(1);
        expect(exit).toHaveBeenCalledWith(0);
    });
});
