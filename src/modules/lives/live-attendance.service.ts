import { randomUUID } from "node:crypto";
import { UniqueConstraintError, type Transaction } from "sequelize";
import { sequelize } from "../../database/sequelize.js";
import {
    ConflictError,
    ForbiddenError,
    NotFoundError
} from "../../shared/errors.js";
import type { UserContext } from "../courses/course.service.js";
import { EnrollmentRepository } from "../enrollments/enrollment.repository.js";
import { LiveAttendanceRepository } from "./live-attendance.repository.js";
import { LiveRepository } from "./live.repository.js";
import type { LiveAccessMode } from "./live.schema.js";
import { verifyPublicToken } from "./live.service.js";

export type AttendanceItemDto = {
    uuid: string;
    firstName: string;
    lastName: string;
    confirmedAt: Date;
};

function formatAttendanceItem(record: {
    get(key: string): unknown;
}): AttendanceItemDto {
    const user = record.get("user") as
        | { get(key: string): unknown }
        | null
        | undefined;

    return {
        uuid: record.get("uuid") as string,
        firstName: (user?.get("firstName") as string | undefined) ?? "",
        lastName: (user?.get("lastName") as string | undefined) ?? "",
        confirmedAt: record.get("confirmedAt") as Date
    };
}

export class LiveAttendanceService {
    constructor(
        private readonly attendanceRepository = new LiveAttendanceRepository(),
        private readonly liveRepository = new LiveRepository(),
        private readonly enrollmentRepository = new EnrollmentRepository()
    ) {}

    private async assertLearnerLiveAccess(
        live: { get(key: string): unknown },
        userId: number,
        publicToken: string | undefined,
        transaction?: Transaction
    ): Promise<void> {
        const liveId = live.get("id") as number;
        const courseId = live.get("courseId") as number;
        const accessMode = live.get("accessMode") as LiveAccessMode;
        const publicLinkEnabled = Boolean(live.get("publicLinkEnabled"));
        const publicTokenHash =
            (live.get("publicTokenHash") as string | null) ?? null;

        if (accessMode === "ENROLLED_ONLY") {
            const enrollment =
                await this.enrollmentRepository.findByCourseAndLearner(
                    courseId,
                    userId,
                    transaction ? { transaction } : undefined
                );
            if (!enrollment) {
                throw new ForbiddenError(
                    "Vous devez être inscrit à ce cours pour accéder aux présences de ce live"
                );
            }
            return;
        }

        if (accessMode === "PUBLIC_DIRECT") {
            if (!publicLinkEnabled) {
                throw new ForbiddenError(
                    "Le lien public de ce live est désactivé"
                );
            }
            if (!verifyPublicToken(publicToken, publicTokenHash)) {
                throw new ForbiddenError("Lien public invalide");
            }
            return;
        }

        const joinRequest =
            await this.liveRepository.findJoinRequestBySessionAndUser(
                liveId,
                userId,
                transaction ? { transaction } : undefined
            );

        if (!joinRequest || joinRequest.get("status") !== "APPROVED") {
            throw new ForbiddenError(
                "Votre accès à ce live n'a pas encore été approuvé"
            );
        }
    }

    async getAttendance(
        liveUuid: string,
        publicTokenHeader: string | undefined,
        user: UserContext
    ) {
        const live = await this.liveRepository.findLiveByUuid(liveUuid);
        if (!live) {
            throw new NotFoundError("Session live introuvable");
        }

        const liveId = live.get("id") as number;
        const teacherId = live.get("teacherId") as number;

        if (user.role === "TEACHER" && teacherId !== user.userId) {
            throw new ForbiddenError(
                "Vous ne pouvez consulter que les présences de vos propres lives"
            );
        }

        if (user.role === "LEARNER") {
            await this.assertLearnerLiveAccess(
                live,
                user.userId,
                publicTokenHeader
            );
        }

        const rows =
            await this.attendanceRepository.findAllByLiveSessionId(liveId);

        const attendees = rows.map(formatAttendanceItem);
        const myRow = rows.find(
            (r) => (r.get("userId") as number) === user.userId
        );

        return {
            confirmedCount: attendees.length,
            attendees,
            myAttendance: myRow ? formatAttendanceItem(myRow) : null
        };
    }

    async confirmAttendance(
        liveUuid: string,
        publicTokenHeader: string | undefined,
        user: UserContext
    ) {
        if (user.role !== "LEARNER") {
            throw new ForbiddenError(
                "Seul un apprenant autorisé peut confirmer sa présence"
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

            if ((live.get("status") as string) !== "LIVE") {
                throw new ConflictError("Ce live est terminé");
            }

            await this.assertLearnerLiveAccess(
                live,
                user.userId,
                publicTokenHeader,
                transaction
            );

            const liveId = live.get("id") as number;
            const existing =
                await this.attendanceRepository.findBySessionAndUser(
                    liveId,
                    user.userId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            if (existing) {
                throw new ConflictError(
                    "Votre présence a déjà été confirmée pour ce live"
                );
            }

            try {
                const created =
                    await this.attendanceRepository.createAttendance(
                        {
                            uuid: randomUUID(),
                            liveSessionId: liveId,
                            userId: user.userId,
                            confirmedAt: new Date()
                        },
                        { transaction }
                    );

                return {
                    uuid: created.get("uuid") as string,
                    confirmedAt: created.get("confirmedAt") as Date
                };
            } catch (error) {
                if (error instanceof UniqueConstraintError) {
                    throw new ConflictError(
                        "Votre présence a déjà été confirmée pour ce live"
                    );
                }
                throw error;
            }
        });
    }
}
