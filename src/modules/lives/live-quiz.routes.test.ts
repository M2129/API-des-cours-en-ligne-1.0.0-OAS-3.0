import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    verifyToken: vi.fn(),
    findActiveSession: vi.fn(),
    findById: vi.fn(),
    listQuizzes: vi.fn(),
    createQuiz: vi.fn(),
    respondToQuiz: vi.fn(),
    closeQuiz: vi.fn(),
    publishResults: vi.fn()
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

vi.mock("./live-quiz.service.js", () => ({
    LiveQuizService: vi.fn(function LiveQuizService() {
        return {
            listQuizzes: mocks.listQuizzes,
            createQuiz: mocks.createQuiz,
            respondToQuiz: mocks.respondToQuiz,
            closeQuiz: mocks.closeQuiz,
            publishResults: mocks.publishResults
        };
    })
}));

import app from "../../app.js";

describe("Live Quiz Routes (/api/lives/:uuid/quizzes)", () => {
    let server: http.Server;
    let baseUrl: string;
    const liveUuid = "550e8400-e29b-41d4-a716-446655440000";
    const quizUuid = "770e8400-e29b-41d4-a716-446655440000";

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

    it("rejette 401 sans authentification", async () => {
        const res = await fetch(`${baseUrl}/api/lives/${liveUuid}/quizzes`);
        expect(res.status).toBe(401);
    });

    it("ADMIN peut consulter GET quizzes mais reçoit 403 sur POST/PATCH/respond", async () => {
        mocks.findById.mockResolvedValue({
            get: vi.fn((key?: string) => (key === "emailVerified" ? true : "ADMIN"))
        });
        mocks.listQuizzes.mockResolvedValue([]);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/quizzes`, {
                headers: { Authorization: "Bearer admin-token" }
            })).status
        ).toBe(200);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/quizzes`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer admin-token"
                },
                body: JSON.stringify({
                    question: "Q?",
                    options: ["A", "B"],
                    correctOptionIndex: 0
                })
            })).status
        ).toBe(403);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/quizzes/${quizUuid}/respond`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer admin-token"
                },
                body: JSON.stringify({ selectedOptionIndex: 0 })
            })).status
        ).toBe(403);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/quizzes/${quizUuid}/close`, {
                method: "PATCH",
                headers: { Authorization: "Bearer admin-token" }
            })).status
        ).toBe(403);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/quizzes/${quizUuid}/publish-results`, {
                method: "PATCH",
                headers: { Authorization: "Bearer admin-token" }
            })).status
        ).toBe(403);
    });

    it("TEACHER crée (201), clôture (200) et publie (200) un QCM, et rejette 400 sur payload invalide", async () => {
        mocks.createQuiz.mockResolvedValue({ uuid: quizUuid, status: "OPEN" });
        mocks.closeQuiz.mockResolvedValue({ uuid: quizUuid, status: "CLOSED" });
        mocks.publishResults.mockResolvedValue({ uuid: quizUuid, resultsPublished: true });

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/quizzes`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({
                    question: "Q?",
                    options: ["Une seule"],
                    correctOptionIndex: 0
                })
            })).status
        ).toBe(400);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/quizzes`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({
                    question: "Q?",
                    options: ["A", "B"],
                    correctOptionIndex: 0
                })
            })).status
        ).toBe(201);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/quizzes/${quizUuid}/close`, {
                method: "PATCH",
                headers: { Authorization: "Bearer teacher-token" }
            })).status
        ).toBe(200);

        expect(
            (await fetch(`${baseUrl}/api/lives/${liveUuid}/quizzes/${quizUuid}/publish-results`, {
                method: "PATCH",
                headers: { Authorization: "Bearer teacher-token" }
            })).status
        ).toBe(200);
    });

    it("LEARNER répond (201) et transmet x-live-public-token", async () => {
        mocks.findById.mockResolvedValue({
            get: vi.fn((key?: string) => (key === "emailVerified" ? true : "LEARNER"))
        });
        mocks.respondToQuiz.mockResolvedValue({ selectedOptionIndex: 1 });

        const res = await fetch(
            `${baseUrl}/api/lives/${liveUuid}/quizzes/${quizUuid}/respond`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer learner-token",
                    "x-live-public-token": "pub-secret"
                },
                body: JSON.stringify({ selectedOptionIndex: 1 })
            }
        );
        expect(res.status).toBe(201);
        expect(mocks.respondToQuiz).toHaveBeenCalledWith(
            liveUuid,
            quizUuid,
            { selectedOptionIndex: 1 },
            "pub-secret",
            expect.objectContaining({ role: "LEARNER" })
        );
    });
});
