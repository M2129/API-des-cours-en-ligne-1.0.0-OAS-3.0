import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    verifyToken: vi.fn(),
    findActiveSession: vi.fn(),
    findById: vi.fn(),
    getAttendance: vi.fn(),
    confirmAttendance: vi.fn()
}));

vi.mock("../../shared/token.js", () => ({
    verifyToken: mocks.verifyToken
}));

vi.mock("../auth/refresh-token.repository.js", () => ({
    RefreshTokenRepository: vi.fn(function RefreshTokenRepository() {
        return {
            findActiveSession: mocks.findActiveSession
        };
    })
}));

vi.mock("../users/user.repository.js", () => ({
    UserRepository: vi.fn(function UserRepository() {
        return {
            findById: mocks.findById
        };
    })
}));

vi.mock("./live-attendance.service.js", () => ({
    LiveAttendanceService: vi.fn(function LiveAttendanceService() {
        return {
            getAttendance: mocks.getAttendance,
            confirmAttendance: mocks.confirmAttendance
        };
    })
}));

import app from "../../app.js";

describe("Live Attendance Routes (/api/lives/:uuid/attendance)", () => {
    let server: http.Server;
    let baseUrl: string;
    const liveUuid = "550e8400-e29b-41d4-a716-446655440000";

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
        mocks.verifyToken.mockReturnValue({ userId: 20, sessionId: "sess-20" });
        mocks.findActiveSession.mockResolvedValue({});
        mocks.findById.mockResolvedValue({
            get: vi.fn((key?: string) => (key === "emailVerified" ? true : "LEARNER"))
        });
    });

    it("rejette 401 sans authentification", async () => {
        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/attendance`)).status
        ).toBe(401);
        expect(
            (
                await fetch(
                    `${baseUrl}/api/lives/${liveUuid}/attendance/confirm`,
                    { method: "POST" }
                )
            ).status
        ).toBe(401);
    });

    it("refuse POST /confirm à TEACHER et ADMIN (403) mais autorise GET", async () => {
        for (const role of ["TEACHER", "ADMIN"] as const) {
            mocks.findById.mockResolvedValue({
                get: vi.fn((key?: string) => (key === "emailVerified" ? true : role))
            });
            mocks.getAttendance.mockResolvedValue({
                confirmedCount: 0,
                attendees: [],
                myAttendance: null
            });

            expect(
                (
                    await fetch(`${baseUrl}/api/lives/${liveUuid}/attendance`, {
                        headers: { Authorization: "Bearer token" }
                    })
                ).status
            ).toBe(200);

            expect(
                (
                    await fetch(
                        `${baseUrl}/api/lives/${liveUuid}/attendance/confirm`,
                        {
                            method: "POST",
                            headers: { Authorization: "Bearer token" }
                        }
                    )
                ).status
            ).toBe(403);
        }
        expect(mocks.confirmAttendance).not.toHaveBeenCalled();
    });

    it("LEARNER confirme sa présence (201) avec req.auth.userId même si un userId est injecté dans le body, et lit uniquement x-live-public-token", async () => {
        mocks.confirmAttendance.mockResolvedValue({
            uuid: "att-1",
            confirmedAt: new Date().toISOString()
        });

        const res = await fetch(
            `${baseUrl}/api/lives/${liveUuid}/attendance/confirm?publicToken=url-token-ignored`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer learner-token",
                    "x-live-public-token": "header-secret"
                },
                body: JSON.stringify({ userId: 999 })
            }
        );

        expect(res.status).toBe(201);
        expect(mocks.confirmAttendance).toHaveBeenCalledWith(
            liveUuid,
            "header-secret",
            expect.objectContaining({ userId: 20, role: "LEARNER" })
        );
    });
});
