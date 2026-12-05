import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UniqueConstraintError } from "sequelize";
import {
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError
} from "../../shared/errors.js";
import type { UserContext } from "../courses/course.service.js";
import { LiveService } from "./live.service.js";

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
    LiveJoinRequest: {}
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

describe("LiveService", () => {
    const teacher: UserContext = { userId: 10, role: "TEACHER" };
    const otherTeacher: UserContext = { userId: 99, role: "TEACHER" };
    const learner: UserContext = { userId: 20, role: "LEARNER" };
    const admin: UserContext = { userId: 1, role: "ADMIN" };

    let mockLiveRepo: {
        createLiveSession: ReturnType<typeof vi.fn>;
        findActiveLiveByCourseId: ReturnType<typeof vi.fn>;
        findLiveByUuid: ReturnType<typeof vi.fn>;
        findLiveDetailsByUuid: ReturnType<typeof vi.fn>;
        findActiveLivesForAdmin: ReturnType<typeof vi.fn>;
        findActiveLivesForTeacher: ReturnType<typeof vi.fn>;
        findActiveLivesForLearner: ReturnType<typeof vi.fn>;
        findJoinRequestBySessionAndUser: ReturnType<typeof vi.fn>;
        createJoinRequest: ReturnType<typeof vi.fn>;
        findJoinRequestsByLiveSessionId: ReturnType<typeof vi.fn>;
        findJoinRequestByUuidAndSession: ReturnType<typeof vi.fn>;
    };
    let mockCourseRepo: {
        findCourseForLock: ReturnType<typeof vi.fn>;
    };
    let mockEnrollmentRepo: {
        findByCourseAndLearner: ReturnType<typeof vi.fn>;
    };
    let mockUserRepo: {
        findById: ReturnType<typeof vi.fn>;
    };
    let mockLivekit: {
        buildParticipantToken: ReturnType<typeof vi.fn>;
        closeRoom: ReturnType<typeof vi.fn>;
    };
    let service: LiveService;

    beforeEach(() => {
        vi.clearAllMocks();

        mockLiveRepo = {
            createLiveSession: vi.fn(),
            findActiveLiveByCourseId: vi.fn(),
            findLiveByUuid: vi.fn(),
            findLiveDetailsByUuid: vi.fn(),
            findActiveLivesForAdmin: vi.fn(),
            findActiveLivesForTeacher: vi.fn(),
            findActiveLivesForLearner: vi.fn(),
            findJoinRequestBySessionAndUser: vi.fn(),
            createJoinRequest: vi.fn(),
            findJoinRequestsByLiveSessionId: vi.fn(),
            findJoinRequestByUuidAndSession: vi.fn()
        };
        mockCourseRepo = {
            findCourseForLock: vi.fn()
        };
        mockEnrollmentRepo = {
            findByCourseAndLearner: vi.fn()
        };
        mockUserRepo = {
            findById: vi.fn(async (id: number) =>
                makeRecord({
                    id,
                    firstName: "User",
                    lastName: String(id),
                    isActive: true
                })
            )
        };
        mockLivekit = {
            buildParticipantToken: vi.fn(async (payload) => ({
                token: `jwt-${payload.role}`,
                url: "wss://test.livekit.cloud",
                identity: payload.identity,
                roomName: payload.roomName,
                expiresInSeconds: 7200
            })),
            closeRoom: vi.fn(async () => undefined)
        };

        service = new LiveService(
            mockLiveRepo as any,
            mockCourseRepo as any,
            mockEnrollmentRepo as any,
            mockUserRepo as any,
            mockLivekit as any
        );
    });

    describe("Démarrage d'un live (startLive)", () => {
        it("permet à un TEACHER actif de démarrer un live pour son propre cours", async () => {
            mockCourseRepo.findCourseForLock.mockResolvedValue(
                makeRecord({ id: 1, teacherId: 10, status: "PUBLISHED" })
            );
            mockLiveRepo.findActiveLiveByCourseId.mockResolvedValue(null);
            mockLiveRepo.createLiveSession.mockImplementation(async (data) =>
                makeRecord({ id: 5, ...data })
            );

            const res = await service.startLive(
                { courseId: 1, title: "Session 1", accessMode: "PUBLIC_DIRECT" },
                teacher
            );

            expect(res.live.status).toBe("LIVE");
            expect(res.live.publicLinkEnabled).toBe(true);
            expect(res.publicToken).toBeTypeOf("string");
            expect(res.publicToken).toHaveLength(64);
            expect((res.live as Record<string, unknown>).publicTokenHash).toBeUndefined();
            expect(res.livekit.token).toBe("jwt-TEACHER_OWNER");
            expect(mockLivekit.buildParticipantToken).toHaveBeenCalledWith(
                expect.objectContaining({
                    role: "TEACHER_OWNER",
                    identity: "user-10-teacher"
                })
            );
        });

        it("refuse qu'un TEACHER démarre un live pour le cours d'un autre enseignant", async () => {
            mockCourseRepo.findCourseForLock.mockResolvedValue(
                makeRecord({ id: 1, teacherId: 99, status: "PUBLISHED" })
            );

            await expect(
                service.startLive(
                    { courseId: 1, accessMode: "ENROLLED_ONLY" },
                    teacher
                )
            ).rejects.toThrow(ForbiddenError);
        });

        it("refuse le démarrage à un LEARNER et à un ADMIN", async () => {
            await expect(
                service.startLive(
                    { courseId: 1, accessMode: "ENROLLED_ONLY" },
                    learner
                )
            ).rejects.toThrow(ForbiddenError);

            await expect(
                service.startLive(
                    { courseId: 1, accessMode: "ENROLLED_ONLY" },
                    admin
                )
            ).rejects.toThrow(ForbiddenError);
        });

        it("refuse le démarrage sur un cours ARCHIVED", async () => {
            mockCourseRepo.findCourseForLock.mockResolvedValue(
                makeRecord({ id: 1, teacherId: 10, status: "ARCHIVED" })
            );

            await expect(
                service.startLive(
                    { courseId: 1, accessMode: "ENROLLED_ONLY" },
                    teacher
                )
            ).rejects.toThrow(BadRequestError);
        });

        it("empêche un double démarrage simultané sur un même cours (409 ConflictError)", async () => {
            mockCourseRepo.findCourseForLock.mockResolvedValue(
                makeRecord({ id: 1, teacherId: 10, status: "PUBLISHED" })
            );
            mockLiveRepo.findActiveLiveByCourseId.mockResolvedValue(
                makeRecord({ id: 9, status: "LIVE" })
            );

            await expect(
                service.startLive(
                    { courseId: 1, accessMode: "ENROLLED_ONLY" },
                    teacher
                )
            ).rejects.toThrow(ConflictError);
        });
    });

    describe("Accès et modes (joinLive)", () => {
        const liveUuid = "550e8400-e29b-41d4-a716-446655440000";

        it("ENROLLED_ONLY : autorise un apprenant inscrit au cours précis et refuse les non-inscrits", async () => {
            mockLiveRepo.findLiveByUuid.mockResolvedValue(
                makeRecord({
                    id: 5,
                    uuid: liveUuid,
                    courseId: 1,
                    teacherId: 10,
                    roomName: "course-1-live",
                    accessMode: "ENROLLED_ONLY",
                    publicLinkEnabled: false,
                    publicTokenHash: null,
                    status: "LIVE",
                    startedAt: new Date()
                })
            );
            mockEnrollmentRepo.findByCourseAndLearner.mockResolvedValueOnce(
                makeRecord({ id: 100, courseId: 1, learnerId: 20 })
            );

            const ok = await service.joinLive(liveUuid, undefined, learner);
            expect(ok.status).toBe("JOINED");
            expect(ok.livekit?.token).toBe("jwt-LEARNER");

            // Non inscrit (ou inscrit uniquement à un autre cours du même prof)
            mockEnrollmentRepo.findByCourseAndLearner.mockResolvedValueOnce(null);
            await expect(
                service.joinLive(liveUuid, undefined, learner)
            ).rejects.toThrow(ForbiddenError);
        });

        it("PUBLIC_DIRECT : valide le secret, refuse lien désactivé ou invalide", async () => {
            const rawSecret = "a".repeat(64);
            const hash = createHash("sha256").update(rawSecret, "utf8").digest("hex");

            const live = makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                teacherId: 10,
                roomName: "course-1-live",
                accessMode: "PUBLIC_DIRECT",
                publicLinkEnabled: true,
                publicTokenHash: hash,
                status: "LIVE",
                startedAt: new Date()
            });
            mockLiveRepo.findLiveByUuid.mockResolvedValue(live);

            const ok = await service.joinLive(liveUuid, rawSecret, learner);
            expect(ok.status).toBe("JOINED");
            expect(ok.livekit?.token).toBe("jwt-LEARNER");

            await expect(
                service.joinLive(liveUuid, "wrong-secret", learner)
            ).rejects.toThrow(ForbiddenError);

            live.attrs.publicLinkEnabled = false;
            await expect(
                service.joinLive(liveUuid, rawSecret, learner)
            ).rejects.toThrow(ForbiddenError);
        });

        it("PUBLIC_WAITING_ROOM : met en attente sans jeton, puis gère refus et acceptation", async () => {
            const rawSecret = "b".repeat(64);
            const hash = createHash("sha256").update(rawSecret, "utf8").digest("hex");
            const live = makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                teacherId: 10,
                roomName: "course-1-live",
                accessMode: "PUBLIC_WAITING_ROOM",
                publicLinkEnabled: true,
                publicTokenHash: hash,
                status: "LIVE",
                startedAt: new Date()
            });
            mockLiveRepo.findLiveByUuid.mockResolvedValue(live);

            const pendingReq = makeRecord({
                id: 77,
                uuid: "660e8400-e29b-41d4-a716-446655440000",
                liveSessionId: 5,
                userId: 20,
                status: "PENDING",
                requestedAt: new Date()
            });

            mockLiveRepo.findJoinRequestBySessionAndUser.mockResolvedValueOnce(null);
            mockLiveRepo.createJoinRequest.mockResolvedValueOnce(pendingReq);

            const firstJoin = await service.joinLive(liveUuid, rawSecret, learner);
            expect(firstJoin.status).toBe("PENDING");
            expect(firstJoin.livekit).toBeNull();

            // Retry avant acceptation
            mockLiveRepo.findJoinRequestBySessionAndUser.mockResolvedValueOnce(pendingReq);
            const secondJoin = await service.joinLive(liveUuid, rawSecret, learner);
            expect(secondJoin.status).toBe("PENDING");
            expect(secondJoin.livekit).toBeNull();

            // Acceptation par le prof
            mockLiveRepo.findJoinRequestByUuidAndSession.mockResolvedValueOnce(pendingReq);
            const reviewed = await service.reviewJoinRequest(
                liveUuid,
                "660e8400-e29b-41d4-a716-446655440000",
                { decision: "APPROVED" },
                teacher
            );
            expect(reviewed.status).toBe("APPROVED");

            mockLiveRepo.findJoinRequestBySessionAndUser.mockResolvedValueOnce(pendingReq);
            const afterApproval = await service.joinLive(liveUuid, rawSecret, learner);
            expect(afterApproval.status).toBe("JOINED");
            expect(afterApproval.livekit?.token).toBe("jwt-LEARNER");

            // Refus
            pendingReq.attrs.status = "REJECTED";
            mockLiveRepo.findJoinRequestBySessionAndUser.mockResolvedValueOnce(pendingReq);
            await expect(
                service.joinLive(liveUuid, rawSecret, learner)
            ).rejects.toThrow(ForbiddenError);
        });

        it("gère la course concurrente sur création simultanée de demande d'attente (UniqueConstraintError)", async () => {
            const rawSecret = "c".repeat(64);
            const hash = createHash("sha256").update(rawSecret, "utf8").digest("hex");
            mockLiveRepo.findLiveByUuid.mockResolvedValue(
                makeRecord({
                    id: 5,
                    uuid: liveUuid,
                    courseId: 1,
                    teacherId: 10,
                    roomName: "course-1-live",
                    accessMode: "PUBLIC_WAITING_ROOM",
                    publicLinkEnabled: true,
                    publicTokenHash: hash,
                    status: "LIVE",
                    startedAt: new Date()
                })
            );

            const existing = makeRecord({
                id: 77,
                uuid: "660e8400-e29b-41d4-a716-446655440000",
                liveSessionId: 5,
                userId: 20,
                status: "PENDING",
                requestedAt: new Date()
            });

            mockLiveRepo.findJoinRequestBySessionAndUser
                .mockResolvedValueOnce(null)
                .mockResolvedValueOnce(existing);
            mockLiveRepo.createJoinRequest.mockRejectedValueOnce(
                new UniqueConstraintError({})
            );

            const res = await service.joinLive(liveUuid, rawSecret, learner);
            expect(res.status).toBe("PENDING");
            expect(res.livekit).toBeNull();
        });
    });

    describe("Supervision ADMIN et Fin du live", () => {
        const liveUuid = "550e8400-e29b-41d4-a716-446655440000";

        it("ADMIN peut lister les lives actifs et obtenir un jeton d'observation seule, mais ne peut pas terminer un live", async () => {
            const live = makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                teacherId: 10,
                roomName: "course-1-live",
                accessMode: "ENROLLED_ONLY",
                publicLinkEnabled: false,
                publicTokenHash: null,
                status: "LIVE",
                startedAt: new Date()
            });
            mockLiveRepo.findActiveLivesForAdmin.mockResolvedValue([live]);
            mockLiveRepo.findLiveByUuid.mockResolvedValue(live);

            const list = await service.getActiveLives(admin);
            expect(list).toHaveLength(1);

            const joined = await service.joinLive(liveUuid, undefined, admin);
            expect(joined.livekit?.token).toBe("jwt-ADMIN");
            expect(mockLivekit.buildParticipantToken).toHaveBeenCalledWith(
                expect.objectContaining({ role: "ADMIN" })
            );

            await expect(service.endLive(liveUuid, admin)).rejects.toThrow(
                ForbiddenError
            );
        });

        it("seul le TEACHER propriétaire peut terminer son live et un live ENDED refuse les nouvelles connexions", async () => {
            const live = makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                teacherId: 10,
                roomName: "course-1-live",
                accessMode: "ENROLLED_ONLY",
                publicLinkEnabled: false,
                publicTokenHash: null,
                status: "LIVE",
                startedAt: new Date()
            });
            mockLiveRepo.findLiveByUuid.mockResolvedValue(live);

            await expect(service.endLive(liveUuid, otherTeacher)).rejects.toThrow(
                ForbiddenError
            );
            await expect(service.endLive(liveUuid, learner)).rejects.toThrow(
                ForbiddenError
            );

            const ended = await service.endLive(liveUuid, teacher);
            expect(ended.status).toBe("ENDED");
            expect(mockLivekit.closeRoom).toHaveBeenCalledWith("course-1-live");

            // Tentative répétée et nouvelle connexion sur live ENDED
            await expect(service.endLive(liveUuid, teacher)).rejects.toThrow(
                ConflictError
            );
            await expect(
                service.joinLive(liveUuid, undefined, learner)
            ).rejects.toThrow(ConflictError);
        });

        it("togglePublicLink permet d'activer/désactiver le lien public en cours de live", async () => {
            const live = makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                teacherId: 10,
                roomName: "course-1-live",
                accessMode: "PUBLIC_DIRECT",
                publicLinkEnabled: true,
                publicTokenHash: "old-hash",
                status: "LIVE",
                startedAt: new Date()
            });
            mockLiveRepo.findLiveByUuid.mockResolvedValue(live);

            const disabled = await service.togglePublicLink(liveUuid, false, teacher);
            expect(disabled.live.publicLinkEnabled).toBe(false);
            expect(disabled.publicToken).toBeNull();

            const enabled = await service.togglePublicLink(liveUuid, true, teacher);
            expect(enabled.live.publicLinkEnabled).toBe(true);
            expect(enabled.publicToken).toHaveLength(64);
        });

        it("lève NotFoundError si la session live est introuvable", async () => {
            mockLiveRepo.findLiveByUuid.mockResolvedValue(null);
            await expect(
                service.joinLive(liveUuid, undefined, learner)
            ).rejects.toThrow(NotFoundError);
        });
    });
});
