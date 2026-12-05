import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { UniqueConstraintError } from "sequelize";
import { sequelize } from "../../database/sequelize.js";
import {
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError
} from "../../shared/errors.js";
import { CourseRepository } from "../courses/course.repository.js";
import type { UserContext } from "../courses/course.service.js";
import { EnrollmentRepository } from "../enrollments/enrollment.repository.js";
import { UserRepository } from "../users/user.repository.js";
import { LiveRepository } from "./live.repository.js";
import type {
    LiveAccessMode,
    ReviewJoinRequestInput,
    StartLiveInput
} from "./live.schema.js";
import { LiveKitService } from "./livekit.service.js";

function hashPublicToken(token: string): string {
    return createHash("sha256").update(token, "utf8").digest("hex");
}

export function verifyPublicToken(
    rawToken: string | undefined,
    storedHash: string | null
): boolean {
    if (!rawToken || !storedHash) {
        return false;
    }

    const incomingHash = hashPublicToken(rawToken);
    const incomingBuf = Buffer.from(incomingHash, "hex");
    const storedBuf = Buffer.from(storedHash, "hex");

    if (incomingBuf.length === 0 || incomingBuf.length !== storedBuf.length) {
        return false;
    }

    return timingSafeEqual(incomingBuf, storedBuf);
}

function sanitizeLiveSession(session: { get(key: string): unknown }) {
    return {
        id: session.get("id") as number,
        uuid: session.get("uuid") as string,
        courseId: session.get("courseId") as number,
        teacherId: session.get("teacherId") as number,
        roomName: session.get("roomName") as string,
        title: (session.get("title") as string | null) ?? null,
        accessMode: session.get("accessMode") as LiveAccessMode,
        publicLinkEnabled: Boolean(session.get("publicLinkEnabled")),
        status: session.get("status") as "LIVE" | "ENDED",
        startedAt: session.get("startedAt") as Date,
        endedAt: (session.get("endedAt") as Date | null) ?? null,
        ...(session.get("course") !== undefined
            ? { course: session.get("course") }
            : {}),
        ...(session.get("teacher") !== undefined
            ? { teacher: session.get("teacher") }
            : {})
    };
}

function sanitizeJoinRequest(req: { get(key: string): unknown }) {
    const userObj = req.get("user") as
        | { get?(key: string): unknown; firstName?: string; lastName?: string }
        | undefined;
    const firstName =
        typeof userObj?.get === "function"
            ? (userObj.get("firstName") as string | undefined)
            : userObj?.firstName;
    const lastName =
        typeof userObj?.get === "function"
            ? (userObj.get("lastName") as string | undefined)
            : userObj?.lastName;
    const displayName =
        `${firstName ?? ""} ${lastName ?? ""}`.trim() ||
        `Apprenant ${req.get("userId") as number}`;

    return {
        type: "USER" as const,
        id: req.get("id") as number,
        uuid: req.get("uuid") as string,
        liveSessionId: req.get("liveSessionId") as number,
        userId: req.get("userId") as number,
        displayName,
        status: req.get("status") as "PENDING" | "APPROVED" | "REJECTED",
        requestedAt: req.get("requestedAt") as Date,
        reviewedAt: (req.get("reviewedAt") as Date | null) ?? null,
        reviewedBy: (req.get("reviewedBy") as number | null) ?? null,
        ...(req.get("user") !== undefined ? { user: req.get("user") } : {})
    };
}

function sanitizeGuestRequest(req: { get(key: string): unknown }) {
    return {
        type: "GUEST" as const,
        id: req.get("id") as number,
        uuid: req.get("uuid") as string,
        liveSessionId: req.get("liveSessionId") as number,
        guestNumber: req.get("guestNumber") as number,
        displayName: req.get("displayName") as string,
        status: req.get("status") as
            | "PENDING"
            | "APPROVED"
            | "REJECTED"
            | "REVOKED"
            | "EXPIRED",
        requestedAt: req.get("requestedAt") as Date,
        expiresAt: req.get("expiresAt") as Date,
        reviewedAt: (req.get("reviewedAt") as Date | null) ?? null,
        reviewedBy: (req.get("reviewedBy") as number | null) ?? null
    };
}

const GUEST_REQUEST_TTL_MS = 2 * 60 * 60 * 1000; // 2 heures maximum

export class LiveService {
    constructor(
        private readonly liveRepository = new LiveRepository(),
        private readonly courseRepository = new CourseRepository(),
        private readonly enrollmentRepository = new EnrollmentRepository(),
        private readonly userRepository = new UserRepository(),
        private readonly livekitService = new LiveKitService()
    ) {}

    private async assertActiveUser(userId: number) {
        const userRecord = await this.userRepository.findById(userId);
        if (!userRecord || userRecord.get("isActive") === false) {
            throw new ForbiddenError("Compte utilisateur inactif ou introuvable");
        }
        return userRecord;
    }

    private formatParticipantName(
        userRecord: { get(key: string): unknown },
        fallbackId: number
    ): string {
        const firstName = (userRecord.get("firstName") as string | undefined) ?? "";
        const lastName = (userRecord.get("lastName") as string | undefined) ?? "";
        const fullName = `${firstName} ${lastName}`.trim();
        return fullName || `Utilisateur ${fallbackId}`;
    }

    async startLive(data: StartLiveInput, user: UserContext) {
        if (user.role !== "TEACHER") {
            throw new ForbiddenError(
                "Seul un enseignant peut démarrer un live"
            );
        }

        const teacherRecord = await this.assertActiveUser(user.userId);
        const teacherName = this.formatParticipantName(teacherRecord, user.userId);

        return sequelize.transaction(async (transaction) => {
            const course = await this.courseRepository.findCourseForLock(
                data.courseId,
                { transaction }
            );

            if (!course) {
                throw new NotFoundError("Cours introuvable");
            }

            if ((course.get("teacherId") as number) !== user.userId) {
                throw new ForbiddenError(
                    "Vous ne pouvez démarrer un live que pour vos propres cours"
                );
            }

            if ((course.get("status") as string) === "ARCHIVED") {
                throw new BadRequestError(
                    "Impossible de démarrer un live pour un cours archivé"
                );
            }

            const internalCourseId = course.get("id") as number;
            const existingActive =
                await this.liveRepository.findActiveLiveByCourseId(
                    internalCourseId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            if (existingActive) {
                throw new ConflictError(
                    "Un live est déjà actif pour ce cours"
                );
            }

            const liveUuid = randomUUID();
            const roomName = `course-${internalCourseId}-${liveUuid}`;
            const usesPublicLink = data.accessMode !== "ENROLLED_ONLY";
            const rawPublicToken = usesPublicLink
                ? randomBytes(32).toString("hex")
                : null;
            const publicTokenHash = rawPublicToken
                ? hashPublicToken(rawPublicToken)
                : null;

            const created = await this.liveRepository.createLiveSession(
                {
                    uuid: liveUuid,
                    courseId: internalCourseId,
                    teacherId: user.userId,
                    roomName,
                    title: data.title ?? null,
                    accessMode: data.accessMode,
                    publicLinkEnabled: usesPublicLink,
                    publicTokenHash,
                    status: "LIVE",
                    startedAt: new Date()
                },
                { transaction }
            );

            const livekit = await this.livekitService.buildParticipantToken({
                roomName,
                identity: `user-${user.userId}-teacher`,
                name: teacherName,
                role: "TEACHER_OWNER"
            });

            return {
                live: sanitizeLiveSession(created),
                publicToken: rawPublicToken,
                livekit
            };
        });
    }

    async getActiveLives(user: UserContext) {
        if (user.role === "ADMIN") {
            const lives = await this.liveRepository.findActiveLivesForAdmin();
            return lives.map(sanitizeLiveSession);
        }

        if (user.role === "TEACHER") {
            const lives = await this.liveRepository.findActiveLivesForTeacher(
                user.userId
            );
            return lives.map(sanitizeLiveSession);
        }

        const lives = await this.liveRepository.findActiveLivesForLearner(
            user.userId
        );
        return lives.map(sanitizeLiveSession);
    }

    async getLiveDetails(liveUuid: string, user: UserContext) {
        if (user.role !== "ADMIN" && user.role !== "TEACHER") {
            throw new ForbiddenError(
                "Vous ne disposez pas de cette autorisation"
            );
        }

        const live = await this.liveRepository.findLiveDetailsByUuid(liveUuid);
        if (!live) {
            throw new NotFoundError("Session live introuvable");
        }

        if (
            user.role === "TEACHER" &&
            (live.get("teacherId") as number) !== user.userId
        ) {
            throw new ForbiddenError(
                "Vous ne pouvez consulter que vos propres sessions live"
            );
        }

        return sanitizeLiveSession(live);
    }

    async joinLive(
        liveUuid: string,
        publicToken: string | undefined,
        user: UserContext
    ) {
        const userRecord = await this.assertActiveUser(user.userId);
        const participantName = this.formatParticipantName(
            userRecord,
            user.userId
        );

        return sequelize.transaction(async (transaction) => {
            const live = await this.liveRepository.findLiveByUuid(liveUuid, {
                transaction,
                lock: transaction.LOCK.UPDATE
            });

            if (!live) {
                throw new NotFoundError("Session live introuvable");
            }

            if ((live.get("status") as string) !== "LIVE") {
                throw new ConflictError("Ce live est terminé");
            }

            const roomName = live.get("roomName") as string;
            const liveId = live.get("id") as number;
            const courseId = live.get("courseId") as number;
            const teacherId = live.get("teacherId") as number;
            const accessMode = live.get("accessMode") as LiveAccessMode;
            const publicLinkEnabled = Boolean(live.get("publicLinkEnabled"));
            const publicTokenHash =
                (live.get("publicTokenHash") as string | null) ?? null;

            if (user.role === "ADMIN") {
                const livekit = await this.livekitService.buildParticipantToken({
                    roomName,
                    identity: `user-${user.userId}-admin`,
                    name: participantName,
                    role: "ADMIN"
                });

                return {
                    status: "JOINED" as const,
                    live: sanitizeLiveSession(live),
                    livekit
                };
            }

            if (user.role === "TEACHER") {
                if (teacherId !== user.userId) {
                    throw new ForbiddenError(
                        "Vous ne pouvez pas rejoindre le live d'un autre enseignant"
                    );
                }

                const livekit = await this.livekitService.buildParticipantToken({
                    roomName,
                    identity: `user-${user.userId}-teacher`,
                    name: participantName,
                    role: "TEACHER_OWNER"
                });

                return {
                    status: "JOINED" as const,
                    live: sanitizeLiveSession(live),
                    livekit
                };
            }

            if (accessMode === "ENROLLED_ONLY") {
                const enrollment =
                    await this.enrollmentRepository.findByCourseAndLearner(
                        courseId,
                        user.userId,
                        { transaction }
                    );

                if (!enrollment) {
                    throw new ForbiddenError(
                        "Vous devez être inscrit à ce cours pour rejoindre ce live"
                    );
                }

                const livekit = await this.livekitService.buildParticipantToken({
                    roomName,
                    identity: `user-${user.userId}-learner`,
                    name: participantName,
                    role: "LEARNER"
                });

                return {
                    status: "JOINED" as const,
                    live: sanitizeLiveSession(live),
                    livekit
                };
            }

            if (!publicLinkEnabled) {
                throw new ForbiddenError("Le lien public de ce live est désactivé");
            }

            if (!verifyPublicToken(publicToken, publicTokenHash)) {
                throw new ForbiddenError("Lien public invalide");
            }

            if (accessMode === "PUBLIC_DIRECT") {
                const livekit = await this.livekitService.buildParticipantToken({
                    roomName,
                    identity: `user-${user.userId}-learner`,
                    name: participantName,
                    role: "LEARNER"
                });

                return {
                    status: "JOINED" as const,
                    live: sanitizeLiveSession(live),
                    livekit
                };
            }

            // PUBLIC_WAITING_ROOM
            let joinRequest =
                await this.liveRepository.findJoinRequestBySessionAndUser(
                    liveId,
                    user.userId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            if (!joinRequest) {
                try {
                    joinRequest = await this.liveRepository.createJoinRequest(
                        {
                            uuid: randomUUID(),
                            liveSessionId: liveId,
                            userId: user.userId,
                            status: "PENDING",
                            requestedAt: new Date()
                        },
                        { transaction }
                    );
                } catch (error) {
                    if (error instanceof UniqueConstraintError) {
                        joinRequest =
                            await this.liveRepository.findJoinRequestBySessionAndUser(
                                liveId,
                                user.userId,
                                { transaction, lock: transaction.LOCK.UPDATE }
                            );
                    } else {
                        throw error;
                    }
                }
            }

            const reqStatus = joinRequest!.get("status") as
                | "PENDING"
                | "APPROVED"
                | "REJECTED";

            if (reqStatus === "REJECTED") {
                throw new ForbiddenError(
                    "Votre demande d'accès à ce live a été refusée"
                );
            }

            if (reqStatus === "PENDING") {
                return {
                    status: "PENDING" as const,
                    live: sanitizeLiveSession(live),
                    request: sanitizeJoinRequest(joinRequest!),
                    livekit: null
                };
            }

            const livekit = await this.livekitService.buildParticipantToken({
                roomName,
                identity: `user-${user.userId}-learner`,
                name: participantName,
                role: "LEARNER"
            });

            return {
                status: "JOINED" as const,
                live: sanitizeLiveSession(live),
                request: sanitizeJoinRequest(joinRequest!),
                livekit
            };
        });
    }

    async getJoinRequests(liveUuid: string, user: UserContext) {
        if (user.role !== "TEACHER") {
            throw new ForbiddenError(
                "Seul l'enseignant propriétaire peut consulter les demandes"
            );
        }

        const live = await this.liveRepository.findLiveByUuid(liveUuid);
        if (!live) {
            throw new NotFoundError("Session live introuvable");
        }

        if ((live.get("teacherId") as number) !== user.userId) {
            throw new ForbiddenError(
                "Vous ne pouvez consulter que les demandes de vos propres lives"
            );
        }

        const liveId = live.get("id") as number;
        const userRequests =
            await this.liveRepository.findJoinRequestsByLiveSessionId(liveId);
        const guestRequests =
            typeof this.liveRepository.findGuestRequestsByLiveSessionId ===
            "function"
                ? await this.liveRepository.findGuestRequestsByLiveSessionId(
                      liveId
                  )
                : [];

        return [
            ...userRequests.map(sanitizeJoinRequest),
            ...guestRequests.map(sanitizeGuestRequest)
        ].sort(
            (a, b) =>
                new Date(a.requestedAt).getTime() -
                new Date(b.requestedAt).getTime()
        );
    }

    async reviewJoinRequest(
        liveUuid: string,
        requestUuid: string,
        data: ReviewJoinRequestInput,
        user: UserContext
    ) {
        if (user.role !== "TEACHER") {
            throw new ForbiddenError(
                "Seul l'enseignant propriétaire peut traiter les demandes"
            );
        }

        return sequelize.transaction(async (transaction) => {
            const live = await this.liveRepository.findLiveByUuid(liveUuid, {
                transaction,
                lock: transaction.LOCK.UPDATE
            });

            if (!live) {
                throw new NotFoundError("Session live introuvable");
            }

            if ((live.get("teacherId") as number) !== user.userId) {
                throw new ForbiddenError(
                    "Vous ne pouvez traiter que les demandes de vos propres lives"
                );
            }

            if ((live.get("status") as string) !== "LIVE") {
                throw new ConflictError("Ce live est terminé");
            }

            const liveId = live.get("id") as number;
            const joinRequest =
                await this.liveRepository.findJoinRequestByUuidAndSession(
                    requestUuid,
                    liveId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            if (joinRequest) {
                if (data.decision === "REVOKED") {
                    throw new BadRequestError(
                        "La révocation immédiate s'applique uniquement aux demandes invitées"
                    );
                }

                await joinRequest.update(
                    {
                        status: data.decision,
                        reviewedAt: new Date(),
                        reviewedBy: user.userId
                    },
                    { transaction }
                );

                return sanitizeJoinRequest(joinRequest);
            }

            const guestRequest =
                typeof this.liveRepository.findGuestRequestByUuidAndSession ===
                "function"
                    ? await this.liveRepository.findGuestRequestByUuidAndSession(
                          requestUuid,
                          liveId,
                          { transaction, lock: transaction.LOCK.UPDATE }
                      )
                    : null;

            if (!guestRequest) {
                throw new NotFoundError("Demande d'accès introuvable");
            }

            const currentStatus = guestRequest.get("status") as string;
            const expiresAt = new Date(
                guestRequest.get("expiresAt") as string | Date
            );
            const isExpired = Date.now() >= expiresAt.getTime();

            if (data.decision === "APPROVED") {
                if (!Boolean(live.get("publicLinkEnabled"))) {
                    throw new ForbiddenError(
                        "Le lien public de ce live est désactivé"
                    );
                }

                if (isExpired) {
                    await guestRequest.update(
                        { status: "EXPIRED" },
                        { transaction }
                    );
                    throw new ConflictError("Cette demande invitée a expiré");
                }

                if (currentStatus !== "PENDING") {
                    throw new ConflictError(
                        "Seule une demande en attente peut être approuvée"
                    );
                }

                await guestRequest.update(
                    {
                        status: "APPROVED",
                        reviewedAt: new Date(),
                        reviewedBy: user.userId
                    },
                    { transaction }
                );

                return sanitizeGuestRequest(guestRequest);
            }

            if (data.decision === "REJECTED") {
                if (currentStatus !== "PENDING") {
                    throw new ConflictError(
                        "Seule une demande en attente peut être refusée"
                    );
                }

                await guestRequest.update(
                    {
                        status: "REJECTED",
                        reviewedAt: new Date(),
                        reviewedBy: user.userId
                    },
                    { transaction }
                );

                return sanitizeGuestRequest(guestRequest);
            }

            // REVOKED
            if (
                isExpired &&
                (currentStatus === "APPROVED" || currentStatus === "PENDING")
            ) {
                await guestRequest.update(
                    { status: "EXPIRED" },
                    { transaction }
                );
                throw new ConflictError("Cette demande invitée a expiré");
            }

            if (currentStatus !== "APPROVED") {
                throw new ConflictError(
                    "Seule une demande approuvée peut être révoquée"
                );
            }

            await guestRequest.update(
                {
                    status: "REVOKED",
                    reviewedAt: new Date(),
                    reviewedBy: user.userId
                },
                { transaction }
            );

            await this.livekitService.removeParticipant(
                live.get("roomName") as string,
                `guest-${requestUuid}`
            );

            return sanitizeGuestRequest(guestRequest);
        });
    }

    async requestGuestJoin(
        liveUuid: string,
        publicTokenHeader: string | undefined,
        guestTokenHeader: string | undefined
    ) {
        return sequelize.transaction(async (transaction) => {
            const live = await this.liveRepository.findLiveByUuid(liveUuid, {
                transaction,
                lock: transaction.LOCK.UPDATE
            });

            if (!live) {
                throw new NotFoundError("Session live introuvable");
            }

            if ((live.get("status") as string) !== "LIVE") {
                throw new ConflictError("Ce live est terminé");
            }

            if (
                (live.get("accessMode") as string) !== "PUBLIC_WAITING_ROOM"
            ) {
                throw new ForbiddenError(
                    "L'accès invité anonyme est uniquement autorisé en mode PUBLIC_WAITING_ROOM"
                );
            }

            if (!Boolean(live.get("publicLinkEnabled"))) {
                throw new ForbiddenError(
                    "Le lien public de ce live est désactivé"
                );
            }

            const publicTokenHash =
                (live.get("publicTokenHash") as string | null) ?? null;

            if (!verifyPublicToken(publicTokenHeader, publicTokenHash)) {
                throw new ForbiddenError("Lien public invalide");
            }

            const liveId = live.get("id") as number;

            // Reconnexion avec un jeton invité existant : ne pas créer de doublon
            if (guestTokenHeader) {
                const incomingHash = hashPublicToken(guestTokenHeader);
                const existing =
                    await this.liveRepository.findGuestRequestByTokenHashAndSession(
                        incomingHash,
                        liveId,
                        { transaction, lock: transaction.LOCK.UPDATE }
                    );

                if (
                    !existing ||
                    !verifyPublicToken(
                        guestTokenHeader,
                        existing.get("guestTokenHash") as string
                    )
                ) {
                    throw new ForbiddenError("Jeton invité invalide");
                }

                return this.evaluateGuestStatusResponse(live, existing, transaction);
            }

            const currentCounter = Number(live.get("guestCounter") ?? 0);
            const nextNumber = currentCounter + 1;
            await live.update(
                { guestCounter: nextNumber },
                { transaction }
            );

            const rawGuestToken = randomBytes(32).toString("hex");
            const guestTokenHash = hashPublicToken(rawGuestToken);
            const requestUuid = randomUUID();
            const now = new Date();
            const expiresAt = new Date(now.getTime() + GUEST_REQUEST_TTL_MS);

            const created = await this.liveRepository.createGuestRequest(
                {
                    uuid: requestUuid,
                    liveSessionId: liveId,
                    guestNumber: nextNumber,
                    displayName: `Invité ${nextNumber}`,
                    guestTokenHash,
                    status: "PENDING",
                    requestedAt: now,
                    expiresAt
                },
                { transaction }
            );

            return {
                status: "PENDING" as const,
                request: sanitizeGuestRequest(created),
                guestToken: rawGuestToken,
                livekit: null
            };
        });
    }

    async getGuestJoinStatus(
        liveUuid: string,
        requestUuid: string,
        guestTokenHeader: string | undefined
    ) {
        return sequelize.transaction(async (transaction) => {
            const live = await this.liveRepository.findLiveByUuid(liveUuid, {
                transaction,
                lock: transaction.LOCK.UPDATE
            });

            if (!live) {
                throw new NotFoundError("Session live introuvable");
            }

            const liveId = live.get("id") as number;
            const guestRequest =
                await this.liveRepository.findGuestRequestByUuidAndSession(
                    requestUuid,
                    liveId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            if (!guestRequest) {
                throw new NotFoundError("Demande invitée introuvable");
            }

            const storedHash =
                (guestRequest.get("guestTokenHash") as string | null) ?? null;
            if (!verifyPublicToken(guestTokenHeader, storedHash)) {
                throw new ForbiddenError("Jeton invité invalide");
            }

            if ((live.get("status") as string) !== "LIVE") {
                if ((guestRequest.get("status") as string) === "PENDING") {
                    await guestRequest.update(
                        { status: "EXPIRED" },
                        { transaction }
                    );
                }
                throw new ConflictError("Ce live est terminé");
            }

            if (!Boolean(live.get("publicLinkEnabled"))) {
                throw new ForbiddenError(
                    "Le lien public de ce live est désactivé"
                );
            }

            return this.evaluateGuestStatusResponse(
                live,
                guestRequest,
                transaction
            );
        });
    }

    private async evaluateGuestStatusResponse(
        live: { get(key: string): unknown },
        guestRequest: {
            get(key: string): unknown;
            update(
                data: Record<string, unknown>,
                opts: { transaction: unknown }
            ): Promise<unknown>;
        },
        transaction: unknown
    ) {
        let currentStatus = guestRequest.get("status") as
            | "PENDING"
            | "APPROVED"
            | "REJECTED"
            | "REVOKED"
            | "EXPIRED";

        const expiresAt = new Date(
            guestRequest.get("expiresAt") as string | Date
        );
        const remainingMs = expiresAt.getTime() - Date.now();

        if (
            remainingMs <= 0 &&
            (currentStatus === "PENDING" || currentStatus === "APPROVED")
        ) {
            await guestRequest.update({ status: "EXPIRED" }, { transaction });
            currentStatus = "EXPIRED";
        }

        if (currentStatus !== "APPROVED") {
            return {
                status: currentStatus,
                request: sanitizeGuestRequest(guestRequest),
                livekit: null
            };
        }

        const requestUuid = guestRequest.get("uuid") as string;
        const displayName = guestRequest.get("displayName") as string;
        const roomName = live.get("roomName") as string;
        const ttlSeconds = Math.max(
            1,
            Math.min(7200, Math.floor(remainingMs / 1000))
        );

        const livekit = await this.livekitService.buildParticipantToken({
            roomName,
            identity: `guest-${requestUuid}`,
            name: displayName,
            metadata: JSON.stringify({ role: "GUEST" }),
            role: "GUEST",
            ttlSeconds
        });

        return {
            status: "APPROVED" as const,
            request: sanitizeGuestRequest(guestRequest),
            livekit
        };
    }

    async togglePublicLink(
        liveUuid: string,
        enabled: boolean,
        user: UserContext
    ) {
        if (user.role !== "TEACHER") {
            throw new ForbiddenError(
                "Seul l'enseignant propriétaire peut gérer le lien public"
            );
        }

        return sequelize.transaction(async (transaction) => {
            const live = await this.liveRepository.findLiveByUuid(liveUuid, {
                transaction,
                lock: transaction.LOCK.UPDATE
            });

            if (!live) {
                throw new NotFoundError("Session live introuvable");
            }

            if ((live.get("teacherId") as number) !== user.userId) {
                throw new ForbiddenError(
                    "Vous ne pouvez modifier que le lien public de vos propres lives"
                );
            }

            if ((live.get("status") as string) !== "LIVE") {
                throw new ConflictError("Ce live est terminé");
            }

            if ((live.get("accessMode") as string) === "ENROLLED_ONLY") {
                throw new BadRequestError(
                    "Le lien public n'est pas disponible en mode ENROLLED_ONLY"
                );
            }

            if (enabled) {
                const rawPublicToken = randomBytes(32).toString("hex");
                const publicTokenHash = hashPublicToken(rawPublicToken);

                await live.update(
                    {
                        publicLinkEnabled: true,
                        publicTokenHash
                    },
                    { transaction }
                );

                return {
                    live: sanitizeLiveSession(live),
                    publicToken: rawPublicToken
                };
            }

            await live.update(
                {
                    publicLinkEnabled: false
                },
                { transaction }
            );

            return {
                live: sanitizeLiveSession(live),
                publicToken: null
            };
        });
    }

    async endLive(liveUuid: string, user: UserContext) {
        if (user.role !== "TEACHER") {
            throw new ForbiddenError(
                "Seul l'enseignant propriétaire peut terminer un live"
            );
        }

        return sequelize.transaction(async (transaction) => {
            const live = await this.liveRepository.findLiveByUuid(liveUuid, {
                transaction,
                lock: transaction.LOCK.UPDATE
            });

            if (!live) {
                throw new NotFoundError("Session live introuvable");
            }

            if ((live.get("teacherId") as number) !== user.userId) {
                throw new ForbiddenError(
                    "Vous ne pouvez terminer que vos propres lives"
                );
            }

            if ((live.get("status") as string) === "ENDED") {
                throw new ConflictError("Ce live est déjà terminé");
            }

            await live.update(
                {
                    status: "ENDED",
                    endedAt: new Date()
                },
                { transaction }
            );

            if (
                typeof this.liveRepository
                    .expirePendingGuestRequestsByLiveSessionId === "function"
            ) {
                await this.liveRepository.expirePendingGuestRequestsByLiveSessionId(
                    live.get("id") as number,
                    { transaction }
                );
            }

            await this.livekitService.closeRoom(
                live.get("roomName") as string
            );

            return sanitizeLiveSession(live);
        });
    }
}
