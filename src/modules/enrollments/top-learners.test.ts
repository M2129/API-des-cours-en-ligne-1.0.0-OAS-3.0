import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    verifyToken: vi.fn(),
    findActiveSession: vi.fn(),
    findByIdUser: vi.fn(),
    findTopLearners: vi.fn()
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
            findById: mocks.findByIdUser
        };
    })
}));

vi.mock("./enrollment.repository.js", () => ({
    EnrollmentRepository: vi.fn(function EnrollmentRepository() {
        return {
            findTopLearners: mocks.findTopLearners
        };
    })
}));

import app from "../../app.js";

describe("Endpoint GET /api/learners/top/:rang", () => {
    let server: http.Server;
    let baseUrl: string;

    beforeAll(async () => {
        server = http.createServer(app);
        await new Promise<void>((resolve) => {
            server.listen(0, () => resolve());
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

        mocks.verifyToken.mockReturnValue({
            userId: 1,
            sessionId: "session-teacher-1"
        });
        mocks.findActiveSession.mockResolvedValue({});
        mocks.findByIdUser.mockImplementation(async (id: number | string) => ({
            get: vi.fn((key: string) => {
                if (key === "role") return "TEACHER";
                if (key === "id") return 1;
                return id;
            })
        }));
    });

    it("doit retourner 401 si l'utilisateur n'est pas authentifié", async () => {
        const response = await fetch(`${baseUrl}/api/learners/top/2`);
        expect(response.status).toBe(401);
        expect(mocks.findTopLearners).not.toHaveBeenCalled();

        const altResponse = await fetch(`${baseUrl}/learners/top/2`);
        expect(altResponse.status).toBe(401);
        expect(mocks.findTopLearners).not.toHaveBeenCalled();
    });

    it("doit retourner 403 si l'utilisateur authentifié n'a pas le rôle autorisé (LEARNER)", async () => {
        mocks.findByIdUser.mockImplementation(async () => ({
            get: vi.fn((key: string) => (key === "role" ? "LEARNER" : 20))
        }));

        const response = await fetch(`${baseUrl}/api/learners/top/2`, {
            headers: {
                Authorization: "Bearer learner-token"
            }
        });
        expect(response.status).toBe(403);
        expect(mocks.findTopLearners).not.toHaveBeenCalled();
    });

    it("doit retourner 400 si le rang est supérieur à 10", async () => {
        const response = await fetch(`${baseUrl}/api/learners/top/11`, {
            headers: {
                Authorization: "Bearer teacher-token"
            }
        });
        expect(response.status).toBe(400);

        const body = await response.json();
        expect(body).toHaveProperty("code", "VALIDATION_ERROR");
        expect(body).toHaveProperty("details");
    });

    it("doit retourner 400 si le rang est 0 ou négatif", async () => {
        const resZero = await fetch(`${baseUrl}/api/learners/top/0`, {
            headers: {
                Authorization: "Bearer teacher-token"
            }
        });
        expect(resZero.status).toBe(400);

        const resNeg = await fetch(`${baseUrl}/api/learners/top/-5`, {
            headers: {
                Authorization: "Bearer teacher-token"
            }
        });
        expect(resNeg.status).toBe(400);
    });

    it("doit retourner 400 si le rang n'est pas un nombre entier", async () => {
        const resNonInt = await fetch(`${baseUrl}/api/learners/top/abc`, {
            headers: {
                Authorization: "Bearer teacher-token"
            }
        });
        expect(resNonInt.status).toBe(400);

        const resFloat = await fetch(`${baseUrl}/api/learners/top/2.5`, {
            headers: {
                Authorization: "Bearer teacher-token"
            }
        });
        expect(resFloat.status).toBe(400);
    });

    it("doit retourner 200 pour un TEACHER et exclure le champ email", async () => {
        mocks.findTopLearners.mockResolvedValueOnce([
            {
                learner: {
                    id: 1,
                    uuid: "u-1",
                    firstName: "Alice",
                    lastName: "Dupont",
                    email: "alice@example.com"
                },
                enrolledCount: 5
            },
            {
                learner: {
                    id: 2,
                    uuid: "u-2",
                    firstName: "Bob",
                    lastName: "Martin",
                    email: "bob@example.com"
                },
                enrolledCount: 3
            }
        ]);

        const response = await fetch(`${baseUrl}/api/learners/top/2`, {
            headers: {
                Authorization: "Bearer teacher-token"
            }
        });
        expect(response.status).toBe(200);

        const data = await response.json();
        expect(mocks.findTopLearners).toHaveBeenCalledWith(2);
        expect(Array.isArray(data)).toBe(true);
        expect(data).toHaveLength(2);

        expect(data[0]).toEqual({
            nom: "Alice Dupont",
            firstName: "Alice",
            lastName: "Dupont",
            nombreFoisInscrit: 5,
            courseCount: 5
        });
        expect(data[0]).not.toHaveProperty("email");

        expect(data[1]).toEqual({
            nom: "Bob Martin",
            firstName: "Bob",
            lastName: "Martin",
            nombreFoisInscrit: 3,
            courseCount: 3
        });
        expect(data[1]).not.toHaveProperty("email");
    });

    it("doit retourner 200 pour un ADMIN", async () => {
        mocks.findByIdUser.mockImplementation(async () => ({
            get: vi.fn((key: string) => (key === "role" ? "ADMIN" : 99))
        }));
        mocks.findTopLearners.mockResolvedValueOnce([]);

        const response = await fetch(`${baseUrl}/api/learners/top/5`, {
            headers: {
                Authorization: "Bearer admin-token"
            }
        });
        expect(response.status).toBe(200);
        expect(mocks.findTopLearners).toHaveBeenCalledWith(5);
    });

    it("doit fonctionner avec le rang maximum 10", async () => {
        mocks.findTopLearners.mockResolvedValueOnce([]);

        const response = await fetch(`${baseUrl}/api/learners/top/10`, {
            headers: {
                Authorization: "Bearer teacher-token"
            }
        });
        expect(response.status).toBe(200);

        const data = await response.json();
        expect(mocks.findTopLearners).toHaveBeenCalledWith(10);
        expect(data).toEqual([]);
    });

    it("doit fonctionner aussi sur la route alternative /learners/top/:rang", async () => {
        mocks.findTopLearners.mockResolvedValueOnce([]);

        const response = await fetch(`${baseUrl}/learners/top/1`, {
            headers: {
                Authorization: "Bearer teacher-token"
            }
        });
        expect(response.status).toBe(200);
        expect(mocks.findTopLearners).toHaveBeenCalledWith(1);
    });
});
