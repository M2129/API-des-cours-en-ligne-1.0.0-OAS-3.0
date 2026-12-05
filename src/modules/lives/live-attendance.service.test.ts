import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UniqueConstraintError } from "sequelize";
import { ConflictError, ForbiddenError } from "../../shared/errors.js";
import type { UserContext } from "../courses/course.service.js";
import { LiveAttendanceService } from "./live-attendance.service.js";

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
    LiveQuizResponse: {},
    LiveAttendance: {}
}));

function makeRecord(initial: Record<string, unknown>) {
    const attrs = { ...initial };
    return {
        attrs,
        get: vi.fn((key: string) => attrs[key])
    };
}

describe("LiveAttendanceService", () => {
    const teacher: UserContext = { userId: 10, role: "TEACHER" };
    const otherTeacher: UserContext = { userId: 99, role: "TEACHER" };
    const learner: UserContext = { userId: 20, role: "LEARNER" };
    const admin: UserContext = { userId: 1, role: "ADMIN" };
    const liveUuid = "550e8400-e29b-41d4-a716-446655440000";

    let mockAttendanceRepo: {
        findBySessionAndUser: ReturnType<typeof vi.fn>;
        createAttendance: ReturnType<typeof vi.fn>;
        findAllByLiveSessionId: ReturnType<typeof vi.fn>;
    };
    let mockLiveRepo: {
        findLiveByUuid: ReturnType<typeof vi.fn>;
        findJoinRequestBySessionAndUser: ReturnType<typeof vi.fn>;
    };
    let mockEnrollmentRepo: {
        findByCourseAndLearner: ReturnType<typeof vi.fn>;
    };
    let service: LiveAttendanceService;

    beforeEach(() => {
        vi.clearAllMocks();

        mockAttendanceRepo = {
            findBySessionAndUser: vi.fn(),
            createAttendance: vi.fn(),
            findAllByLiveSessionId: vi.fn()
        };
        mockLiveRepo = {
            findLiveByUuid: vi.fn(),
            findJoinRequestBySessionAndUser: vi.fn()
        };
        mockEnrollmentRepo = {
            findByCourseAndLearner: vi.fn()
        };

        service = new LiveAttendanceService(
            mockAttendanceRepo as any,
            mockLiveRepo as any,
            mockEnrollmentRepo as any
        );
    });

    it("accorde et refuse confirmation/consultation selon les 3 modes (ENROLLED_ONLY, PUBLIC_DIRECT, PUBLIC_WAITING_ROOM)", async () => {
        mockAttendanceRepo.findBySessionAndUser.mockResolvedValue(null);
        mockAttendanceRepo.createAttendance.mockImplementation(async (data) =>
            makeRecord({ id: 1, ...data })
        );

        // 1. ENROLLED_ONLY : inscrit OK, non inscrit refusé
        mockLiveRepo.findLiveByUuid.mockResolvedValue(
            makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                teacherId: 10,
                status: "LIVE",
                accessMode: "ENROLLED_ONLY"
            })
        );
        mockEnrollmentRepo.findByCourseAndLearner.mockResolvedValueOnce(
            makeRecord({ id: 1 })
        );
        const okEnrolled = await service.confirmAttendance(
            liveUuid,
            undefined,
            learner
        );
        expect(okEnrolled.uuid).toBeTypeOf("string");

        mockEnrollmentRepo.findByCourseAndLearner.mockResolvedValueOnce(null);
        await expect(
            service.confirmAttendance(liveUuid, undefined, learner)
        ).rejects.toThrow(ForbiddenError);

        // 2. PUBLIC_DIRECT : token valide OK, token invalide refusé
        const rawSecret = "e".repeat(64);
        const hash = createHash("sha256").update(rawSecret, "utf8").digest("hex");
        mockLiveRepo.findLiveByUuid.mockResolvedValue(
            makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                teacherId: 10,
                status: "LIVE",
                accessMode: "PUBLIC_DIRECT",
                publicLinkEnabled: true,
                publicTokenHash: hash
            })
        );
        await expect(
            service.confirmAttendance(liveUuid, "bad-token", learner)
        ).rejects.toThrow(ForbiddenError);
        await expect(
            service.confirmAttendance(liveUuid, rawSecret, learner)
        ).resolves.toMatchObject({ uuid: expect.any(String) });

        // 3. PUBLIC_WAITING_ROOM : sans approbation refusé, APPROVED OK
        mockLiveRepo.findLiveByUuid.mockResolvedValue(
            makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                teacherId: 10,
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
            service.confirmAttendance(liveUuid, rawSecret, learner)
        ).rejects.toThrow(ForbiddenError);

        mockLiveRepo.findJoinRequestBySessionAndUser.mockResolvedValueOnce(
            makeRecord({ status: "APPROVED" })
        );
        await expect(
            service.confirmAttendance(liveUuid, rawSecret, learner)
        ).resolves.toMatchObject({ uuid: expect.any(String) });
    });

    it("refuse confirmAttendance à TEACHER et ADMIN, et contrôle les droits de GET", async () => {
        await expect(
            service.confirmAttendance(liveUuid, undefined, teacher)
        ).rejects.toThrow(ForbiddenError);
        await expect(
            service.confirmAttendance(liveUuid, undefined, admin)
        ).rejects.toThrow(ForbiddenError);

        mockLiveRepo.findLiveByUuid.mockResolvedValue(
            makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                teacherId: 10,
                status: "LIVE",
                accessMode: "ENROLLED_ONLY"
            })
        );
        mockAttendanceRepo.findAllByLiveSessionId.mockResolvedValue([]);

        await expect(
            service.getAttendance(liveUuid, undefined, otherTeacher)
        ).rejects.toThrow(ForbiddenError);
        await expect(
            service.getAttendance(liveUuid, undefined, teacher)
        ).resolves.toEqual({ confirmedCount: 0, attendees: [], myAttendance: null });
        await expect(
            service.getAttendance(liveUuid, undefined, admin)
        ).resolves.toEqual({ confirmedCount: 0, attendees: [], myAttendance: null });
    });

    it("gère la persistance, le refus des doublons (409), le confirmedAt initial et UniqueConstraintError", async () => {
        const firstConfirmedAt = new Date("2026-12-02T11:00:00Z");
        mockLiveRepo.findLiveByUuid.mockResolvedValue(
            makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                teacherId: 10,
                status: "LIVE",
                accessMode: "ENROLLED_ONLY"
            })
        );
        mockEnrollmentRepo.findByCourseAndLearner.mockResolvedValue(
            makeRecord({ id: 1 })
        );

        // Première confirmation
        mockAttendanceRepo.findBySessionAndUser.mockResolvedValueOnce(null);
        mockAttendanceRepo.createAttendance.mockResolvedValueOnce(
            makeRecord({
                id: 1,
                uuid: "att-1",
                userId: 20,
                confirmedAt: firstConfirmedAt
            })
        );
        const created = await service.confirmAttendance(liveUuid, undefined, learner);
        expect(created.confirmedAt).toEqual(firstConfirmedAt);

        // Deuxième confirmation -> 409, ne crée ni ne modifie
        mockAttendanceRepo.findBySessionAndUser.mockResolvedValueOnce(
            makeRecord({ id: 1, uuid: "att-1", confirmedAt: firstConfirmedAt })
        );
        await expect(
            service.confirmAttendance(liveUuid, undefined, learner)
        ).rejects.toThrow(ConflictError);
        expect(mockAttendanceRepo.createAttendance).toHaveBeenCalledTimes(1);

        // Concurrence UniqueConstraintError -> 409
        mockAttendanceRepo.findBySessionAndUser.mockResolvedValueOnce(null);
        mockAttendanceRepo.createAttendance.mockRejectedValueOnce(
            new UniqueConstraintError({})
        );
        await expect(
            service.confirmAttendance(liveUuid, undefined, learner)
        ).rejects.toThrow(ConflictError);
    });

    it("refuse confirmAttendance quand le live est ENDED mais autorise GET après la fin, sans exposer d'email", async () => {
        const confirmedAt = new Date("2026-12-02T11:05:00Z");
        mockLiveRepo.findLiveByUuid.mockResolvedValue(
            makeRecord({
                id: 5,
                uuid: liveUuid,
                courseId: 1,
                teacherId: 10,
                status: "ENDED",
                accessMode: "ENROLLED_ONLY"
            })
        );
        mockEnrollmentRepo.findByCourseAndLearner.mockResolvedValue(
            makeRecord({ id: 1 })
        );

        await expect(
            service.confirmAttendance(liveUuid, undefined, learner)
        ).rejects.toThrow(ConflictError);

        mockAttendanceRepo.findAllByLiveSessionId.mockResolvedValue([
            makeRecord({
                uuid: "att-1",
                userId: 20,
                confirmedAt,
                user: makeRecord({
                    firstName: "Rose",
                    lastName: "Diallo",
                    email: "rose@secret.local"
                })
            })
        ]);

        const dto = await service.getAttendance(liveUuid, undefined, learner);
        expect(dto.confirmedCount).toBe(1);
        expect(dto.attendees).toEqual([
            {
                uuid: "att-1",
                firstName: "Rose",
                lastName: "Diallo",
                confirmedAt
            }
        ]);
        expect(dto.myAttendance).toEqual({
            uuid: "att-1",
            firstName: "Rose",
            lastName: "Diallo",
            confirmedAt
        });
        expect(JSON.stringify(dto)).not.toContain("rose@secret.local");
    });
});
