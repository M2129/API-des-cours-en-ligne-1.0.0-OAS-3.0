import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    BadRequestError,
    ConflictError,
    ForbiddenError,
    ServiceUnavailableError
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
    LiveJoinRequest: {},
    LiveQuiz: {},
    LiveQuizResponse: {},
    LiveAttendance: {},
    LiveGuestRequest: {}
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

describe("LiveService — Visiteurs anonymes (B1/B2)", () => {
    const teacher: UserContext = { userId: 10, role: "TEACHER" };
    const otherTeacher: UserContext = { userId: 99, role: "TEACHER" };
    const liveUuid = "550e8400-e29b-41d4-a716-446655440000";
    const pubSecret = "f".repeat(64);
    const pubHash = createHash("sha256").update(pubSecret, "utf8").digest("hex");

    let mockLiveRepo: {
        findLiveByUuid: ReturnType<typeof vi.fn>;
        findJoinRequestsByLiveSessionId: ReturnType<typeof vi.fn>;
        findJoinRequestByUuidAndSession: ReturnType<typeof vi.fn>;
        createGuestRequest: ReturnType<typeof vi.fn>;
        findGuestRequestsByLiveSessionId: ReturnType<typeof vi.fn>;
        findGuestRequestByUuidAndSession: ReturnType<typeof vi.fn>;
        findGuestRequestByTokenHashAndSession: ReturnType<typeof vi.fn>;
        expirePendingGuestRequestsByLiveSessionId: ReturnType<typeof vi.fn>;
    };
    let mockUserRepo: {
        create: ReturnType<typeof vi.fn>;
        findById: ReturnType<typeof vi.fn>;
    };
    let mockLivekit: {
        buildParticipantToken: ReturnType<typeof vi.fn>;
        closeRoom: ReturnType<typeof vi.fn>;
        removeParticipant: ReturnType<typeof vi.fn>;
    };
    let service: LiveService;

    beforeEach(() => {
        vi.clearAllMocks();
        mockLiveRepo = {
            findLiveByUuid: vi.fn(),
            findJoinRequestsByLiveSessionId: vi.fn().mockResolvedValue([]),
            findJoinRequestByUuidAndSession: vi.fn(),
            createGuestRequest: vi.fn(),
            findGuestRequestsByLiveSessionId: vi.fn().mockResolvedValue([]),
            findGuestRequestByUuidAndSession: vi.fn(),
            findGuestRequestByTokenHashAndSession: vi.fn(),
            expirePendingGuestRequestsByLiveSessionId: vi.fn().mockResolvedValue([0])
        };
        mockUserRepo = {
            create: vi.fn(),
            findById: vi.fn()
        };
        mockLivekit = {
            buildParticipantToken: vi.fn(async (p) => ({
                token: `jwt-${p.identity}`,
                url: "wss://test.livekit.cloud",
                identity: p.identity,
                roomName: p.roomName,
                expiresInSeconds: p.ttlSeconds ?? 7200
            })),
            closeRoom: vi.fn(async () => undefined),
            removeParticipant: vi.fn(async () => undefined)
        };

        service = new LiveService(
            mockLiveRepo as any,
            {} as any,
            {} as any,
            mockUserRepo as any,
            mockLivekit as any
        );
    });

    it("accepte une demande anonyme en PUBLIC_WAITING_ROOM, attribue Invité 1, Invité 2 séquentiellement sans créer de User", async () => {
        const live = makeRecord({
            id: 5,
            uuid: liveUuid,
            courseId: 1,
            teacherId: 10,
            roomName: "course-1-live",
            accessMode: "PUBLIC_WAITING_ROOM",
            publicLinkEnabled: true,
            publicTokenHash: pubHash,
            guestCounter: 0,
            status: "LIVE"
        });
        mockLiveRepo.findLiveByUuid.mockResolvedValue(live);
        mockLiveRepo.createGuestRequest.mockImplementation(async (d) =>
            makeRecord({ id: d.guestNumber, ...d })
        );

        const [r1, r2] = await Promise.all([
            service.requestGuestJoin(liveUuid, pubSecret, undefined),
            service.requestGuestJoin(liveUuid, pubSecret, undefined)
        ]);

        expect(r1.status).toBe("PENDING");
        expect(r1.request.displayName).toBe("Invité 1");
        expect(r2.request.displayName).toBe("Invité 2");
        expect("guestToken" in r1 && r1.guestToken).toBeTruthy();
        const r1Token = "guestToken" in r1 ? r1.guestToken : "";
        expect(r1Token).toHaveLength(64);
        expect(r1.livekit).toBeNull();
        expect(mockUserRepo.create).not.toHaveBeenCalled();

        // Reconnexion avec guestToken existant : ne crée pas de doublon
        const stored1 = makeRecord({
            id: 1,
            uuid: r1.request.uuid,
            liveSessionId: 5,
            guestNumber: 1,
            displayName: "Invité 1",
            guestTokenHash: createHash("sha256")
                .update(r1Token, "utf8")
                .digest("hex"),
            status: "PENDING",
            requestedAt: new Date(),
            expiresAt: new Date(Date.now() + 3600_000)
        });
        mockLiveRepo.findGuestRequestByTokenHashAndSession.mockResolvedValue(stored1);

        const reconnect = await service.requestGuestJoin(
            liveUuid,
            pubSecret,
            r1Token
        );
        expect(reconnect.request.uuid).toBe(r1.request.uuid);
        expect(mockLiveRepo.createGuestRequest).toHaveBeenCalledTimes(2);
    });

    it("refuse guestJoin si mode incorrect, live ENDED, lien désactivé ou token public invalide", async () => {
        const live = makeRecord({
            id: 5,
            uuid: liveUuid,
            accessMode: "PUBLIC_DIRECT",
            publicLinkEnabled: true,
            publicTokenHash: pubHash,
            status: "LIVE"
        });
        mockLiveRepo.findLiveByUuid.mockResolvedValue(live);

        await expect(
            service.requestGuestJoin(liveUuid, pubSecret, undefined)
        ).rejects.toThrow(ForbiddenError);

        live.attrs.accessMode = "PUBLIC_WAITING_ROOM";
        live.attrs.publicLinkEnabled = false;
        await expect(
            service.requestGuestJoin(liveUuid, pubSecret, undefined)
        ).rejects.toThrow(ForbiddenError);

        live.attrs.publicLinkEnabled = true;
        await expect(
            service.requestGuestJoin(liveUuid, "bad-token", undefined)
        ).rejects.toThrow(ForbiddenError);

        live.attrs.status = "ENDED";
        await expect(
            service.requestGuestJoin(liveUuid, pubSecret, undefined)
        ).rejects.toThrow(ConflictError);
    });

    it("vérifie le secret invité, refuse jeton absent/invalide, ne délivre aucun jeton en PENDING, et délivre un jeton GUEST après approbation", async () => {
        const guestSecret = "a".repeat(64);
        const guestHash = createHash("sha256").update(guestSecret, "utf8").digest("hex");
        const reqUuid = "880e8400-e29b-41d4-a716-446655440000";

        const live = makeRecord({
            id: 5,
            uuid: liveUuid,
            teacherId: 10,
            roomName: "course-1-live",
            accessMode: "PUBLIC_WAITING_ROOM",
            publicLinkEnabled: true,
            status: "LIVE"
        });
        const guestReq = makeRecord({
            id: 1,
            uuid: reqUuid,
            liveSessionId: 5,
            guestNumber: 1,
            displayName: "Invité 1",
            guestTokenHash: guestHash,
            status: "PENDING",
            requestedAt: new Date(),
            expiresAt: new Date(Date.now() + 3600_000)
        });

        mockLiveRepo.findLiveByUuid.mockResolvedValue(live);
        mockLiveRepo.findGuestRequestByUuidAndSession.mockResolvedValue(guestReq);

        // Secret absent ou invalide
        await expect(
            service.getGuestJoinStatus(liveUuid, reqUuid, undefined)
        ).rejects.toThrow(ForbiddenError);
        await expect(
            service.getGuestJoinStatus(liveUuid, reqUuid, "wrong-secret")
        ).rejects.toThrow(ForbiddenError);

        // PENDING -> aucun jeton
        const pending = await service.getGuestJoinStatus(liveUuid, reqUuid, guestSecret);
        expect(pending.status).toBe("PENDING");
        expect(pending.livekit).toBeNull();

        // Refus par autre prof
        await expect(
            service.reviewJoinRequest(liveUuid, reqUuid, { decision: "APPROVED" }, otherTeacher)
        ).rejects.toThrow(ForbiddenError);

        // Approbation par prof propriétaire
        const approved = await service.reviewJoinRequest(
            liveUuid,
            reqUuid,
            { decision: "APPROVED" },
            teacher
        );
        expect(approved.status).toBe("APPROVED");

        const statusApproved = await service.getGuestJoinStatus(
            liveUuid,
            reqUuid,
            guestSecret
        );
        expect(statusApproved.status).toBe("APPROVED");
        expect(statusApproved.livekit?.identity).toBe(`guest-${reqUuid}`);
        expect(mockLivekit.buildParticipantToken).toHaveBeenCalledWith(
            expect.objectContaining({
                identity: `guest-${reqUuid}`,
                name: "Invité 1",
                metadata: JSON.stringify({ role: "GUEST" }),
                role: "GUEST"
            })
        );
    });

    it("liste les demandes USER et GUEST sans exposer guestTokenHash, gère refus, révocation (removeParticipant), expiration et fin du live", async () => {
        const guestSecret = "b".repeat(64);
        const guestHash = createHash("sha256").update(guestSecret, "utf8").digest("hex");
        const reqUuid = "990e8400-e29b-41d4-a716-446655440000";

        const live = makeRecord({
            id: 5,
            uuid: liveUuid,
            teacherId: 10,
            roomName: "course-1-live",
            accessMode: "PUBLIC_WAITING_ROOM",
            publicLinkEnabled: true,
            status: "LIVE"
        });
        const guestReq = makeRecord({
            id: 1,
            uuid: reqUuid,
            liveSessionId: 5,
            guestNumber: 1,
            displayName: "Invité 1",
            guestTokenHash: guestHash,
            status: "APPROVED",
            requestedAt: new Date(),
            expiresAt: new Date(Date.now() + 3600_000)
        });

        mockLiveRepo.findLiveByUuid.mockResolvedValue(live);
        mockLiveRepo.findGuestRequestsByLiveSessionId.mockResolvedValue([guestReq]);
        mockLiveRepo.findGuestRequestByUuidAndSession.mockResolvedValue(guestReq);

        const list = await service.getJoinRequests(liveUuid, teacher);
        expect(list).toHaveLength(1);
        expect(list[0]).toMatchObject({ type: "GUEST", displayName: "Invité 1" });
        expect(list[0]).not.toHaveProperty("guestTokenHash");

        // Révocation -> REVOKED + removeParticipant + plus de jeton
        const revoked = await service.reviewJoinRequest(
            liveUuid,
            reqUuid,
            { decision: "REVOKED" },
            teacher
        );
        expect(revoked.status).toBe("REVOKED");
        expect(mockLivekit.removeParticipant).toHaveBeenCalledWith(
            "course-1-live",
            `guest-${reqUuid}`
        );

        const afterRevoke = await service.getGuestJoinStatus(
            liveUuid,
            reqUuid,
            guestSecret
        );
        expect(afterRevoke.status).toBe("REVOKED");
        expect(afterRevoke.livekit).toBeNull();

        // Expiration
        guestReq.attrs.status = "PENDING";
        guestReq.attrs.expiresAt = new Date(Date.now() - 1000);
        const expiredRes = await service.getGuestJoinStatus(
            liveUuid,
            reqUuid,
            guestSecret
        );
        expect(expiredRes.status).toBe("EXPIRED");
        expect(expiredRes.livekit).toBeNull();

        // Fin du live -> expirePending + refuse getGuestJoinStatus
        await service.endLive(liveUuid, teacher);
        expect(
            mockLiveRepo.expirePendingGuestRequestsByLiveSessionId
        ).toHaveBeenCalledWith(5, { transaction: mockTransaction });

        await expect(
            service.getGuestJoinStatus(liveUuid, reqUuid, guestSecret)
        ).rejects.toThrow(ConflictError);
    });

    it("refuse getGuestJoinStatus (403) si le lien public est désactivé sans déconnecter l'invité, et autorise si réactivé", async () => {
        const guestSecret = "c".repeat(64);
        const guestHash = createHash("sha256").update(guestSecret, "utf8").digest("hex");
        const reqUuid = "aa0e8400-e29b-41d4-a716-446655440000";

        const live = makeRecord({
            id: 5,
            uuid: liveUuid,
            teacherId: 10,
            roomName: "course-1-live",
            accessMode: "PUBLIC_WAITING_ROOM",
            publicLinkEnabled: false,
            status: "LIVE"
        });
        const guestReq = makeRecord({
            id: 1,
            uuid: reqUuid,
            liveSessionId: 5,
            guestNumber: 1,
            displayName: "Invité 1",
            guestTokenHash: guestHash,
            status: "APPROVED",
            requestedAt: new Date(),
            expiresAt: new Date(Date.now() + 3600_000)
        });

        mockLiveRepo.findLiveByUuid.mockResolvedValue(live);
        mockLiveRepo.findGuestRequestByUuidAndSession.mockResolvedValue(guestReq);

        await expect(
            service.getGuestJoinStatus(liveUuid, reqUuid, guestSecret)
        ).rejects.toThrow(ForbiddenError);
        expect(mockLivekit.buildParticipantToken).not.toHaveBeenCalled();
        expect(mockLivekit.removeParticipant).not.toHaveBeenCalled();

        live.attrs.publicLinkEnabled = true;
        const okRes = await service.getGuestJoinStatus(liveUuid, reqUuid, guestSecret);
        expect(okRes.status).toBe("APPROVED");
        expect(okRes.livekit?.identity).toBe(`guest-${reqUuid}`);
    });

    it("refuse (409) la révocation pour PENDING, REJECTED, REVOKED, EXPIRED et APPROVED expiré", async () => {
        const reqUuid = "bb0e8400-e29b-41d4-a716-446655440000";
        const live = makeRecord({
            id: 5,
            uuid: liveUuid,
            teacherId: 10,
            roomName: "course-1-live",
            accessMode: "PUBLIC_WAITING_ROOM",
            publicLinkEnabled: true,
            status: "LIVE"
        });
        mockLiveRepo.findLiveByUuid.mockResolvedValue(live);

        for (const status of ["PENDING", "REJECTED", "REVOKED", "EXPIRED"] as const) {
            const reqRecord = makeRecord({
                id: 1,
                uuid: reqUuid,
                liveSessionId: 5,
                guestNumber: 1,
                displayName: "Invité 1",
                status,
                requestedAt: new Date(),
                expiresAt: new Date(Date.now() + 3600_000)
            });
            mockLiveRepo.findGuestRequestByUuidAndSession.mockResolvedValue(reqRecord);

            await expect(
                service.reviewJoinRequest(
                    liveUuid,
                    reqUuid,
                    { decision: "REVOKED" },
                    teacher
                )
            ).rejects.toThrow(ConflictError);
            expect(reqRecord.attrs.status).toBe(status);
        }

        // APPROVED mais expiré -> persiste EXPIRED, ne passe pas à REVOKED, lève ConflictError
        const expiredApproved = makeRecord({
            id: 2,
            uuid: reqUuid,
            liveSessionId: 5,
            guestNumber: 2,
            displayName: "Invité 2",
            status: "APPROVED",
            requestedAt: new Date(Date.now() - 7200_000),
            expiresAt: new Date(Date.now() - 1000)
        });
        mockLiveRepo.findGuestRequestByUuidAndSession.mockResolvedValue(expiredApproved);

        await expect(
            service.reviewJoinRequest(
                liveUuid,
                reqUuid,
                { decision: "REVOKED" },
                teacher
            )
        ).rejects.toThrow(ConflictError);
        expect(expiredApproved.update).toHaveBeenCalledWith(
            { status: "EXPIRED" },
            { transaction: mockTransaction }
        );
        expect(expiredApproved.attrs.status).toBe("EXPIRED");
        expect(mockLivekit.removeParticipant).not.toHaveBeenCalled();
    });

    it("propage l'échec LiveKit lors de la révocation pour rollback transactionnel et préserve les demandes USER", async () => {
        const reqUuid = "cc0e8400-e29b-41d4-a716-446655440000";
        const live = makeRecord({
            id: 5,
            uuid: liveUuid,
            teacherId: 10,
            roomName: "course-1-live",
            accessMode: "PUBLIC_WAITING_ROOM",
            publicLinkEnabled: true,
            status: "LIVE"
        });
        const approvedGuest = makeRecord({
            id: 1,
            uuid: reqUuid,
            liveSessionId: 5,
            guestNumber: 1,
            displayName: "Invité 1",
            status: "APPROVED",
            requestedAt: new Date(),
            expiresAt: new Date(Date.now() + 3600_000)
        });

        mockLiveRepo.findLiveByUuid.mockResolvedValue(live);
        mockLiveRepo.findGuestRequestByUuidAndSession.mockResolvedValue(approvedGuest);
        mockLivekit.removeParticipant.mockRejectedValueOnce(
            new ServiceUnavailableError("Impossible d'expulser le participant LiveKit")
        );

        // Simuler le rollback de la transaction si le callback lève une erreur
        sequelizeTransaction.mockImplementationOnce(async (cb) => {
            const snapshot = { ...approvedGuest.attrs };
            try {
                return await cb(mockTransaction);
            } catch (err) {
                approvedGuest.attrs = snapshot;
                throw err;
            }
        });

        await expect(
            service.reviewJoinRequest(
                liveUuid,
                reqUuid,
                { decision: "REVOKED" },
                teacher
            )
        ).rejects.toThrow(ServiceUnavailableError);
        expect(approvedGuest.attrs.status).toBe("APPROVED");

        // Non-régression des demandes USER
        const userReq = makeRecord({
            id: 10,
            uuid: reqUuid,
            liveSessionId: 5,
            userId: 42,
            status: "PENDING",
            requestedAt: new Date(),
            reviewedAt: null,
            reviewedBy: null
        });
        mockLiveRepo.findJoinRequestByUuidAndSession.mockResolvedValue(userReq);

        await expect(
            service.reviewJoinRequest(
                liveUuid,
                reqUuid,
                { decision: "REVOKED" },
                teacher
            )
        ).rejects.toThrow(BadRequestError);

        const approvedUser = await service.reviewJoinRequest(
            liveUuid,
            reqUuid,
            { decision: "APPROVED" },
            teacher
        );
        expect(approvedUser).toMatchObject({
            type: "USER",
            status: "APPROVED",
            userId: 42
        });
    });
});
