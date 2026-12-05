import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UniqueConstraintError } from "sequelize";
import {
    BadRequestError,
    ConflictError,
    ForbiddenError
} from "../../shared/errors.js";
import type { UserContext } from "../courses/course.service.js";
import { createLiveQuizSchema } from "./live-quiz.schema.js";
import { LiveQuizService } from "./live-quiz.service.js";

const mockTransaction = vi.hoisted(() => ({
    LOCK: { UPDATE: "UPDATE" }
}));

const sequelizeTransaction = vi.hoisted(() =>
    vi.fn(async (cb: (t: typeof mockTransaction) => Promise<unknown>) =>
        cb(mockTransaction)
    )
);

vi.mock("../../database/sequelize.js", () => ({
    sequelize: {
        transaction: sequelizeTransaction,
        define: vi.fn(() => ({
            hasMany: vi.fn(),
            belongsTo: vi.fn()
        }))
    }
}));

vi.mock("../../database/models.js", () => ({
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
    LiveQuizResponse: {}
}));

function makeRecord(initial: Record<string, unknown>) {
    const attrs = { ...initial };
    return {
        attrs,
        get: vi.fn((key: string) => attrs[key]),
        update: vi.fn(async (patch: Record<string, unknown>) => {
            Object.assign(attrs, patch);
            return attrs;
        })
    };
}

describe("LiveQuizService & live-quiz.schema", () => {
    const teacher: UserContext = { userId: 10, role: "TEACHER" };
    const otherTeacher: UserContext = { userId: 99, role: "TEACHER" };
    const learner: UserContext = { userId: 20, role: "LEARNER" };
    const admin: UserContext = { userId: 1, role: "ADMIN" };
    const liveUuid = "550e8400-e29b-41d4-a716-446655440000";
    const quizUuid = "770e8400-e29b-41d4-a716-446655440000";

    let mockQuizRepo: {
        findOpenQuizByLiveSessionId: ReturnType<typeof vi.fn>;
        createQuiz: ReturnType<typeof vi.fn>;
        findQuizzesByLiveSessionId: ReturnType<typeof vi.fn>;
        findQuizByUuidAndSession: ReturnType<typeof vi.fn>;
        findResponseByQuizAndUser: ReturnType<typeof vi.fn>;
        createResponse: ReturnType<typeof vi.fn>;
        findResponsesByQuizId: ReturnType<typeof vi.fn>;
    };
    let mockLiveRepo: {
        findLiveByUuid: ReturnType<typeof vi.fn>;
        findJoinRequestBySessionAndUser: ReturnType<typeof vi.fn>;
    };
    let mockEnrollmentRepo: {
        findByCourseAndLearner: ReturnType<typeof vi.fn>;
    };
    let service: LiveQuizService;

    beforeEach(() => {
        vi.clearAllMocks();

        mockQuizRepo = {
            findOpenQuizByLiveSessionId: vi.fn(),
            createQuiz: vi.fn(),
            findQuizzesByLiveSessionId: vi.fn(),
            findQuizByUuidAndSession: vi.fn(),
            findResponseByQuizAndUser: vi.fn(),
            createResponse: vi.fn(),
            findResponsesByQuizId: vi.fn()
        };
        mockLiveRepo = {
            findLiveByUuid: vi.fn(),
            findJoinRequestBySessionAndUser: vi.fn()
        };
        mockEnrollmentRepo = {
            findByCourseAndLearner: vi.fn()
        };

        service = new LiveQuizService(
            mockQuizRepo as any,
            mockLiveRepo as any,
            mockEnrollmentRepo as any
        );
    });

    it("valide le schéma Zod : refuse < 2 options, > 6 options et correctOptionIndex invalide", () => {
        expect(
            createLiveQuizSchema.safeParse({
                question: "Q1 ?",
                options: ["Une seule"],
                correctOptionIndex: 0
            }).success
        ).toBe(false);

        expect(
            createLiveQuizSchema.safeParse({
                question: "Q1 ?",
                options: ["1", "2", "3", "4", "5", "6", "7"],
                correctOptionIndex: 0
            }).success
        ).toBe(false);

        expect(
            createLiveQuizSchema.safeParse({
                question: "Q1 ?",
                options: ["A", "B"],
                correctOptionIndex: 2
            }).success
        ).toBe(false);

        expect(
            createLiveQuizSchema.safeParse({
                question: "Q1 ?",
                options: ["A", "B"],
                correctOptionIndex: 1
            }).success
        ).toBe(true);
    });

    it("création valide par le propriétaire, et refus par autre prof, ADMIN, live ENDED, ou second QCM OPEN", async () => {
        const live = makeRecord({
            id: 5,
            uuid: liveUuid,
            courseId: 1,
            teacherId: 10,
            status: "LIVE",
            accessMode: "ENROLLED_ONLY"
        });
        mockLiveRepo.findLiveByUuid.mockResolvedValue(live);
        mockQuizRepo.findOpenQuizByLiveSessionId.mockResolvedValue(null);
        mockQuizRepo.createQuiz.mockImplementation(async (data) =>
            makeRecord({ id: 100, ...data })
        );

        const created = await service.createQuiz(
            liveUuid,
            {
                question: "Quel hook gère l'état ?",
                options: ["useState", "useEffect"],
                correctOptionIndex: 0
            },
            teacher
        );
        expect(created.status).toBe("OPEN");
        expect(created.resultsPublished).toBe(false);
        expect(created.correctOptionIndex).toBe(0);

        // Refus autre prof et ADMIN
        await expect(
            service.createQuiz(
                liveUuid,
                { question: "Q", options: ["A", "B"], correctOptionIndex: 0 },
                otherTeacher
            )
        ).rejects.toThrow(ForbiddenError);
        await expect(
            service.createQuiz(
                liveUuid,
                { question: "Q", options: ["A", "B"], correctOptionIndex: 0 },
                admin
            )
        ).rejects.toThrow(ForbiddenError);

        // Refus second QCM OPEN
        mockQuizRepo.findOpenQuizByLiveSessionId.mockResolvedValueOnce(
            makeRecord({ id: 100, status: "OPEN" })
        );
        await expect(
            service.createQuiz(
                liveUuid,
                { question: "Q2", options: ["A", "B"], correctOptionIndex: 0 },
                teacher
            )
        ).rejects.toThrow(ConflictError);

        // Refus si live ENDED
        live.attrs.status = "ENDED";
        await expect(
            service.createQuiz(
                liveUuid,
                { question: "Q2", options: ["A", "B"], correctOptionIndex: 0 },
                teacher
            )
        ).rejects.toThrow(ConflictError);
    });

    it("réponse valide d'un apprenant autorisé (ENROLLED_ONLY), calcul serveur sans divulguer isCorrect, et refus doublon / après clôture", async () => {
        const live = makeRecord({
            id: 5,
            uuid: liveUuid,
            courseId: 1,
            teacherId: 10,
            status: "LIVE",
            accessMode: "ENROLLED_ONLY",
            publicLinkEnabled: false,
            publicTokenHash: null
        });
        const quiz = makeRecord({
            id: 100,
            uuid: quizUuid,
            liveSessionId: 5,
            createdBy: 10,
            question: "2 + 2 ?",
            optionsJson: ["3", "4"],
            correctOptionIndex: 1,
            status: "OPEN",
            resultsPublished: false,
            openedAt: new Date(),
            closedAt: null
        });

        mockLiveRepo.findLiveByUuid.mockResolvedValue(live);
        mockEnrollmentRepo.findByCourseAndLearner.mockResolvedValue(
            makeRecord({ id: 1 })
        );
        mockQuizRepo.findQuizByUuidAndSession.mockResolvedValue(quiz);
        mockQuizRepo.findResponseByQuizAndUser.mockResolvedValueOnce(null);
        mockQuizRepo.createResponse.mockImplementation(async (data) =>
            makeRecord({ id: 50, ...data })
        );

        const resp = await service.respondToQuiz(
            liveUuid,
            quizUuid,
            { selectedOptionIndex: 1 },
            undefined,
            learner
        );
        expect(resp.selectedOptionIndex).toBe(1);
        expect((resp as Record<string, unknown>).isCorrect).toBeUndefined();
        expect(mockQuizRepo.createResponse).toHaveBeenCalledWith(
            expect.objectContaining({ isCorrect: true }),
            expect.anything()
        );

        // Doublon
        mockQuizRepo.findResponseByQuizAndUser.mockResolvedValueOnce(
            makeRecord({ id: 50 })
        );
        await expect(
            service.respondToQuiz(
                liveUuid,
                quizUuid,
                { selectedOptionIndex: 0 },
                undefined,
                learner
            )
        ).rejects.toThrow(ConflictError);

        // Concurrence UniqueConstraintError -> 409 ConflictError
        mockQuizRepo.findResponseByQuizAndUser.mockResolvedValueOnce(null);
        mockQuizRepo.createResponse.mockRejectedValueOnce(
            new UniqueConstraintError({})
        );
        await expect(
            service.respondToQuiz(
                liveUuid,
                quizUuid,
                { selectedOptionIndex: 1 },
                undefined,
                learner
            )
        ).rejects.toThrow(ConflictError);

        // Après clôture -> 409
        quiz.attrs.status = "CLOSED";
        await expect(
            service.respondToQuiz(
                liveUuid,
                quizUuid,
                { selectedOptionIndex: 1 },
                undefined,
                learner
            )
        ).rejects.toThrow(ConflictError);
    });

    it("vérifie l'accès dans les 3 modes (ENROLLED_ONLY, PUBLIC_DIRECT, PUBLIC_WAITING_ROOM)", async () => {
        const quiz = makeRecord({
            id: 100,
            uuid: quizUuid,
            liveSessionId: 5,
            optionsJson: ["A", "B"],
            correctOptionIndex: 0,
            status: "OPEN",
            resultsPublished: false
        });
        mockQuizRepo.findQuizByUuidAndSession.mockResolvedValue(quiz);
        mockQuizRepo.findResponseByQuizAndUser.mockResolvedValue(null);
        mockQuizRepo.createResponse.mockImplementation(async (d) =>
            makeRecord({ id: 51, ...d })
        );

        // 1. ENROLLED_ONLY non inscrit -> 403
        mockLiveRepo.findLiveByUuid.mockResolvedValue(
            makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                status: "LIVE",
                accessMode: "ENROLLED_ONLY"
            })
        );
        mockEnrollmentRepo.findByCourseAndLearner.mockResolvedValueOnce(null);
        await expect(
            service.respondToQuiz(
                liveUuid,
                quizUuid,
                { selectedOptionIndex: 0 },
                undefined,
                learner
            )
        ).rejects.toThrow(ForbiddenError);

        // 2. PUBLIC_DIRECT avec jeton valide vs invalide
        const rawSecret = "d".repeat(64);
        const hash = createHash("sha256").update(rawSecret, "utf8").digest("hex");
        mockLiveRepo.findLiveByUuid.mockResolvedValue(
            makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                status: "LIVE",
                accessMode: "PUBLIC_DIRECT",
                publicLinkEnabled: true,
                publicTokenHash: hash
            })
        );
        await expect(
            service.respondToQuiz(
                liveUuid,
                quizUuid,
                { selectedOptionIndex: 0 },
                "bad-token",
                learner
            )
        ).rejects.toThrow(ForbiddenError);
        await expect(
            service.respondToQuiz(
                liveUuid,
                quizUuid,
                { selectedOptionIndex: 0 },
                rawSecret,
                learner
            )
        ).resolves.toMatchObject({ selectedOptionIndex: 0 });

        // 3. PUBLIC_WAITING_ROOM : PENDING refusé, APPROVED autorisé
        mockLiveRepo.findLiveByUuid.mockResolvedValue(
            makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                status: "LIVE",
                accessMode: "PUBLIC_WAITING_ROOM",
                publicLinkEnabled: true,
                publicTokenHash: hash
            })
        );
        mockLiveRepo.findJoinRequestBySessionAndUser.mockResolvedValueOnce(
            makeRecord({ status: "PENDING" })
        );
        await expect(
            service.respondToQuiz(
                liveUuid,
                quizUuid,
                { selectedOptionIndex: 0 },
                rawSecret,
                learner
            )
        ).rejects.toThrow(ForbiddenError);

        mockLiveRepo.findJoinRequestBySessionAndUser.mockResolvedValueOnce(
            makeRecord({ status: "APPROVED" })
        );
        await expect(
            service.respondToQuiz(
                liveUuid,
                quizUuid,
                { selectedOptionIndex: 0 },
                rawSecret,
                learner
            )
        ).resolves.toMatchObject({ selectedOptionIndex: 0 });
    });

    it("confidentialité avant publication, calcul exact du score, clôture, publication et ADMIN lecture seule", async () => {
        const live = makeRecord({
            id: 5,
            uuid: liveUuid,
            courseId: 1,
            teacherId: 10,
            status: "LIVE",
            accessMode: "ENROLLED_ONLY"
        });
        const quiz = makeRecord({
            id: 100,
            uuid: quizUuid,
            liveSessionId: 5,
            createdBy: 10,
            question: "Q1",
            optionsJson: ["A", "B", "C"],
            correctOptionIndex: 1,
            status: "OPEN",
            resultsPublished: false,
            openedAt: new Date(),
            closedAt: null
        });
        const myResp = makeRecord({
            uuid: "r-1",
            selectedOptionIndex: 1,
            isCorrect: true,
            respondedAt: new Date()
        });
        const allResponses = [
            myResp,
            makeRecord({ uuid: "r-2", selectedOptionIndex: 0, isCorrect: false, respondedAt: new Date() })
        ];

        mockLiveRepo.findLiveByUuid.mockResolvedValue(live);
        mockEnrollmentRepo.findByCourseAndLearner.mockResolvedValue(makeRecord({ id: 1 }));
        mockQuizRepo.findQuizzesByLiveSessionId.mockResolvedValue([quiz]);
        mockQuizRepo.findQuizByUuidAndSession.mockResolvedValue(quiz);
        mockQuizRepo.findResponseByQuizAndUser.mockResolvedValue(myResp);
        mockQuizRepo.findResponsesByQuizId.mockResolvedValue(allResponses);

        // Avant publication : apprenant ne voit ni correctOptionIndex, ni isCorrect, ni stats
        const beforePublish = await service.listQuizzes(liveUuid, undefined, learner);
        expect(beforePublish[0]).not.toHaveProperty("correctOptionIndex");
        expect(beforePublish[0]).not.toHaveProperty("stats");
        expect(beforePublish[0]?.myResponse).not.toHaveProperty("isCorrect");

        // ADMIN peut consulter en lecture seule, mais ne peut pas répondre, clôturer ou publier
        const adminList = await service.listQuizzes(liveUuid, undefined, admin);
        expect(adminList).toHaveLength(1);
        await expect(
            service.respondToQuiz(liveUuid, quizUuid, { selectedOptionIndex: 1 }, undefined, admin)
        ).rejects.toThrow(ForbiddenError);
        await expect(service.closeQuiz(liveUuid, quizUuid, admin)).rejects.toThrow(ForbiddenError);
        await expect(service.publishResults(liveUuid, quizUuid, admin)).rejects.toThrow(ForbiddenError);

        // Publication impossible avant clôture
        await expect(service.publishResults(liveUuid, quizUuid, teacher)).rejects.toThrow(BadRequestError);

        // Clôture puis publication par le propriétaire
        const closed = await service.closeQuiz(liveUuid, quizUuid, teacher);
        expect(closed.status).toBe("CLOSED");

        const published = await service.publishResults(liveUuid, quizUuid, teacher);
        expect(published.resultsPublished).toBe(true);
        expect(published.stats).toEqual({
            totalResponses: 2,
            correctCount: 1,
            correctRate: 50,
            optionCounts: [1, 1, 0]
        });

        // Après publication : l'apprenant voit la bonne réponse, son isCorrect et les statistiques
        const afterPublish = await service.listQuizzes(liveUuid, undefined, learner);
        expect(afterPublish[0]?.correctOptionIndex).toBe(1);
        expect(afterPublish[0]?.myResponse?.isCorrect).toBe(true);
        expect(afterPublish[0]?.stats).toEqual({
            totalResponses: 2,
            correctCount: 1,
            correctRate: 50,
            optionCounts: [1, 1, 0]
        });
    });
});
