import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    verifyToken: vi.fn(),
    findActiveSession: vi.fn(),
    findById: vi.fn(),
    startLive: vi.fn(),
    getActiveLives: vi.fn(),
    getLiveDetails: vi.fn(),
    joinLive: vi.fn(),
    getJoinRequests: vi.fn(),
    reviewJoinRequest: vi.fn(),
    togglePublicLink: vi.fn(),
    endLive: vi.fn()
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
    LiveService: vi.fn(function LiveService() {
        return {
            startLive: mocks.startLive,
            getActiveLives: mocks.getActiveLives,
            getLiveDetails: mocks.getLiveDetails,
            joinLive: mocks.joinLive,
            getJoinRequests: mocks.getJoinRequests,
            reviewJoinRequest: mocks.reviewJoinRequest,
            togglePublicLink: mocks.togglePublicLink,
            endLive: mocks.endLive
        };
    })
}));

import app from "../../app.js";

describe("Live Routes (/api/lives)", () => {
    let server: http.Server;
    let baseUrl: string;
    const liveUuid = "550e8400-e29b-41d4-a716-446655440000";
    const reqUuid = "660e8400-e29b-41d4-a716-446655440000";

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
            get: vi.fn((key?: string) => (key === "emailVerified" ? true : "TEACHER"))
        });
    });

    it("rejette 401 sans authentification sur POST /api/lives et GET /api/lives/active", async () => {
        const res1 = await fetch(`${baseUrl}/api/lives`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ courseId: 1 })
        });
        expect(res1.status).toBe(401);

        const res2 = await fetch(`${baseUrl}/api/lives/active`);
        expect(res2.status).toBe(401);
    });

    it("rejette 403 si LEARNER ou ADMIN tente de démarrer ou terminer un live", async () => {
        mocks.findById.mockResolvedValue({
            get: vi.fn((key?: string) => (key === "emailVerified" ? true : "ADMIN"))
        });

        const startRes = await fetch(`${baseUrl}/api/lives`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: "Bearer admin-token"
            },
            body: JSON.stringify({ courseId: 1, accessMode: "ENROLLED_ONLY" })
        });
        expect(startRes.status).toBe(403);

        const endRes = await fetch(`${baseUrl}/api/lives/${liveUuid}/end`, {
            method: "POST",
            headers: { Authorization: "Bearer admin-token" }
        });
        expect(endRes.status).toBe(403);
        expect(mocks.startLive).not.toHaveBeenCalled();
        expect(mocks.endLive).not.toHaveBeenCalled();
    });

    it("démarre un live (201) et rejette 400 sur accessMode invalide", async () => {
        mocks.startLive.mockResolvedValue({
            live: { uuid: liveUuid, status: "LIVE" },
            publicToken: null,
            livekit: { token: "jwt" }
        });

        const badRes = await fetch(`${baseUrl}/api/lives`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: "Bearer teacher-token"
            },
            body: JSON.stringify({ courseId: 1, accessMode: "ANONYMOUS" })
        });
        expect(badRes.status).toBe(400);

        const okRes = await fetch(`${baseUrl}/api/lives`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: "Bearer teacher-token"
            },
            body: JSON.stringify({ courseId: 1, accessMode: "ENROLLED_ONLY" })
        });
        expect(okRes.status).toBe(201);
        expect(mocks.startLive).toHaveBeenCalledTimes(1);
    });

    it("transmet x-live-public-token ou body.publicToken sur POST /api/lives/:uuid/join", async () => {
        mocks.findById.mockResolvedValue({
            get: vi.fn((key?: string) => (key === "emailVerified" ? true : "LEARNER"))
        });
        mocks.joinLive.mockResolvedValue({ status: "JOINED", livekit: { token: "jwt" } });

        const res = await fetch(`${baseUrl}/api/lives/${liveUuid}/join`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: "Bearer learner-token",
                "x-live-public-token": "secret-from-header"
            },
            body: JSON.stringify({})
        });

        expect(res.status).toBe(200);
        expect(mocks.joinLive).toHaveBeenCalledWith(
            liveUuid,
            "secret-from-header",
            expect.objectContaining({ role: "LEARNER" })
        );
    });

    it("gère GET active, GET details, GET/PATCH requests, PATCH public-link et POST end", async () => {
        mocks.getActiveLives.mockResolvedValue([]);
        mocks.getLiveDetails.mockResolvedValue({ uuid: liveUuid });
        mocks.getJoinRequests.mockResolvedValue([]);
        mocks.reviewJoinRequest.mockResolvedValue({ uuid: reqUuid, status: "APPROVED" });
        mocks.togglePublicLink.mockResolvedValue({ live: { publicLinkEnabled: false }, publicToken: null });
        mocks.endLive.mockResolvedValue({ uuid: liveUuid, status: "ENDED" });

        expect(
            (await fetch(`${baseUrl}/api/lives/active`, {
                headers: { Authorization: "Bearer teacher-token" }
            })).status
        ).toBe(200);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}`, {
                headers: { Authorization: "Bearer teacher-token" }
            })).status
        ).toBe(200);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/requests`, {
                headers: { Authorization: "Bearer teacher-token" }
            })).status
        ).toBe(200);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/requests/${reqUuid}`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ decision: "APPROVED" })
            })).status
        ).toBe(200);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/public-link`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ enabled: false })
            })).status
        ).toBe(200);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/end`, {
                method: "POST",
                headers: { Authorization: "Bearer teacher-token" }
            })).status
        ).toBe(200);
    });
});
