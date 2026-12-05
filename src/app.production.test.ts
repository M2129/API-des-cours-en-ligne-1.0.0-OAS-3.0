import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    authenticate: vi.fn()
}));

vi.mock("./database/sequelize.js", () => ({
    sequelize: {
        authenticate: mocks.authenticate,
        define: vi.fn(() => ({
            hasMany: vi.fn(),
            belongsTo: vi.fn(),
            hasOne: vi.fn()
        })),
        close: vi.fn()
    },
    connectDatabase: vi.fn(),
    disconnectDatabase: vi.fn()
}));

vi.mock("./database/models.js", () => ({
    LoginLog: {},
    RefreshToken: {},
    AuthToken: {},
    User: {},
    Course: {},
    Module: {},
    Lesson: {},
    Enrollment: {},
    LessonProgress: {},
    LiveSession: {},
    LiveJoinRequest: {},
    LiveQuiz: {},
    LiveQuizResponse: {},
    LiveAttendance: {},
    LiveGuestRequest: {}
}));

vi.mock("./config/env.js", async () => {
    const actual = await vi.importActual<typeof import("./config/env.js")>(
        "./config/env.js"
    );
    return {
        ...actual,
        env: {
            ...actual.env,
            nodeEnv: "production",
            corsOrigins: ["https://app.dlearning.com"],
            apiPublicUrl: "https://api.dlearning.com",
            smtpHost: "smtp.dlearning.com",
            smtpPort: 587,
            smtpUser: "mailer",
            smtpPass: "dummy-smtp-pass",
            emailFrom: "noreply@dlearning.com",
            appUrl: "https://app.dlearning.com"
        }
    };
});

import app from "./app.js";

describe("App en mode production (CORS, trust proxy, routes test, Swagger, health)", () => {
    let server: http.Server;
    let baseUrl: string;

    beforeAll(async () => {
        await new Promise<void>((resolve) => {
            server = app.listen(0, "127.0.0.1", () => resolve());
        });
        const address = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${address.port}`;
    });

    afterAll(async () => {
        await new Promise<void>((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()));
        });
    });

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("configure trust proxy à 1", () => {
        expect(app.get("trust proxy")).toBe(1);
    });

    it("autorise l'origine CORS configurée et les headers personnalisés des invités, refuse une origine inconnue", async () => {
        const allowedPreflight = await fetch(`${baseUrl}/health`, {
            method: "OPTIONS",
            headers: {
                Origin: "https://app.dlearning.com",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers":
                    "Authorization, Content-Type, x-live-public-token, x-live-guest-token"
            }
        });

        expect(allowedPreflight.headers.get("access-control-allow-origin")).toBe(
            "https://app.dlearning.com"
        );
        const allowHeaders =
            allowedPreflight.headers
                .get("access-control-allow-headers")
                ?.toLowerCase() ?? "";
        expect(allowHeaders).toContain("x-live-public-token");
        expect(allowHeaders).toContain("x-live-guest-token");

        const deniedRes = await fetch(`${baseUrl}/health`, {
            headers: {
                Origin: "https://evil.example.com"
            }
        });
        expect(deniedRes.headers.get("access-control-allow-origin")).toBeNull();
    });

    it("désactive les routes de test et /api-docs en production", async () => {
        const testEnroll1 = await fetch(
            `${baseUrl}/test/courses/1/enrolls`,
            { method: "POST" }
        );
        expect(testEnroll1.status).toBe(404);

        const testEnroll2 = await fetch(
            `${baseUrl}/api/test/courses/1/enrolls`,
            { method: "POST" }
        );
        expect(testEnroll2.status).toBe(404);

        const testRoles = await fetch(`${baseUrl}/api/test/roles`);
        expect(testRoles.status).toBe(404);

        const swaggerRes = await fetch(`${baseUrl}/api-docs`);
        expect(swaggerRes.status).toBe(404);
    });

    it("retourne 200 sur /health et 200/503 sur /health/database sans exposer de détails internes", async () => {
        const health = await fetch(`${baseUrl}/health`);
        expect(health.status).toBe(200);
        const healthJson = (await health.json()) as { status: string };
        expect(healthJson.status).toBe("ok");

        mocks.authenticate.mockResolvedValueOnce(undefined);
        const dbOk = await fetch(`${baseUrl}/health/database`);
        expect(dbOk.status).toBe(200);
        expect(await dbOk.json()).toEqual({ status: "ok" });

        mocks.authenticate.mockRejectedValueOnce(
            new Error("Access denied for user 'root'@'10.0.0.5'")
        );
        const dbFail = await fetch(`${baseUrl}/health/database`);
        expect(dbFail.status).toBe(503);
        const dbFailJson = (await dbFail.json()) as {
            status: string;
            message: string;
        };
        expect(dbFailJson).toEqual({
            status: "error",
            message: "Base de données inaccessible"
        });
        expect(dbFailJson.message).not.toContain("root");
    });
});
