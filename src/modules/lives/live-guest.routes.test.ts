import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    verifyToken: vi.fn(),
    findActiveSession: vi.fn(),
    findById: vi.fn(),
    requestGuestJoin: vi.fn(),
    getGuestJoinStatus: vi.fn(),
    reviewJoinRequest: vi.fn(),
    getJoinRequests: vi.fn()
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

vi.mock("./live.service.js", () => ({
    verifyPublicToken: vi.fn(),
    LiveService: vi.fn(function LiveService() {
        return {
            requestGuestJoin: mocks.requestGuestJoin,
            getGuestJoinStatus: mocks.getGuestJoinStatus,
            reviewJoinRequest: mocks.reviewJoinRequest,
            getJoinRequests: mocks.getJoinRequests
        };
    })
}));

import app from "../../app.js";

describe("Live Guest Routes (/api/lives/:uuid/guest-*)", () => {
    let server: http.Server;
    let baseUrl: string;
    const liveUuid = "550e8400-e29b-41d4-a716-446655440000";
    const reqUuid = "880e8400-e29b-41d4-a716-446655440000";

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
        mocks.verifyToken.mockReturnValue({ userId: 10, sessionId: "sess-10" });
        mocks.findActiveSession.mockResolvedValue({});
        mocks.findById.mockResolvedValue({
            get: vi.fn((key?: string) => (key === "emailVerified" ? true : "LEARNER"))
        });
    });

    it("POST /guest-join fonctionne sans JWT utilisateur et lit uniquement x-live-public-token", async () => {
        mocks.requestGuestJoin.mockResolvedValue({
            status: "PENDING",
            request: { uuid: reqUuid, displayName: "Invité 1" },
            guestToken: "guest-sec",
            livekit: null
        });

        const res = await fetch(
            `${baseUrl}/api/lives/${liveUuid}/guest-join?publicToken=ignored-url-token`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-live-public-token": "header-pub-token"
                },
                body: JSON.stringify({})
            }
        );

        expect(res.status).toBe(201);
        expect(mocks.requestGuestJoin).toHaveBeenCalledWith(
            liveUuid,
            "header-pub-token",
            undefined
        );
    });

    it("GET /guest-requests/:requestUuid/status fonctionne sans JWT utilisateur et transmet x-live-guest-token", async () => {
        mocks.getGuestJoinStatus.mockResolvedValue({
            status: "APPROVED",
            livekit: { token: "lk-guest-jwt" }
        });

        const res = await fetch(
            `${baseUrl}/api/lives/${liveUuid}/guest-requests/${reqUuid}/status`,
            {
                headers: { "x-live-guest-token": "guest-sec" }
            }
        );

        expect(res.status).toBe(200);
        expect(mocks.getGuestJoinStatus).toHaveBeenCalledWith(
            liveUuid,
            reqUuid,
            "guest-sec"
        );
    });

    it("refuse les routes de gestion (revoke, requests, quizzes, attendance) aux invités sans JWT et aux LEARNER (401/403)", async () => {
        // Sans JWT -> 401
        expect(
            (
                await fetch(
                    `${baseUrl}/api/lives/${liveUuid}/guest-requests/${reqUuid}/revoke`,
                    { method: "POST" }
                )
            ).status
        ).toBe(401);

        expect(
            (
                await fetch(`${baseUrl}/api/lives/${liveUuid}/quizzes`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        question: "Q?",
                        options: ["A", "B"],
                        correctOptionIndex: 0
                    })
                })
            ).status
        ).toBe(401);

        expect(
            (
                await fetch(
                    `${baseUrl}/api/lives/${liveUuid}/attendance/confirm`,
                    { method: "POST" }
                )
            ).status
        ).toBe(401);

        // LEARNER sur revoke -> 403
        expect(
            (
                await fetch(
                    `${baseUrl}/api/lives/${liveUuid}/guest-requests/${reqUuid}/revoke`,
                    {
                        method: "POST",
                        headers: { Authorization: "Bearer learner-token" }
                    }
                )
            ).status
        ).toBe(403);
    });
});
