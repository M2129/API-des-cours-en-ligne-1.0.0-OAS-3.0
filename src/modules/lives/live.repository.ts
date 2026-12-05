import { Op, type Transaction } from "sequelize";
import {
    Course,
    Enrollment,
    LiveGuestRequest,
    LiveJoinRequest,
    LiveSession,
    User
} from "../../database/models.js";
import type {
    LiveAccessMode,
    LiveGuestRequestStatus,
    LiveJoinRequestStatus,
    LiveSessionStatus
} from "./live.schema.js";

export type LiveQueryOptions = {
    transaction?: Transaction;
    lock?: Transaction["LOCK"]["UPDATE"];
};

export type CreateLiveSessionData = {
    uuid: string;
    courseId: number;
    teacherId: number;
    roomName: string;
    title: string | null;
    accessMode: LiveAccessMode;
    publicLinkEnabled: boolean;
    publicTokenHash: string | null;
    status: LiveSessionStatus;
    startedAt: Date;
};

export type CreateLiveJoinRequestData = {
    uuid: string;
    liveSessionId: number;
    userId: number;
    status: LiveJoinRequestStatus;
    requestedAt: Date;
};

export type CreateLiveGuestRequestData = {
    uuid: string;
    liveSessionId: number;
    guestNumber: number;
    displayName: string;
    guestTokenHash: string;
    status: LiveGuestRequestStatus;
    requestedAt: Date;
    expiresAt: Date;
};

const courseInclude = {
    model: Course,
    as: "course",
    attributes: ["id", "uuid", "title", "status", "teacherId"]
};

const teacherInclude = {
    model: User,
    as: "teacher",
    attributes: ["id", "uuid", "firstName", "lastName"]
};

export class LiveRepository {
    createLiveSession(
        data: CreateLiveSessionData,
        options?: LiveQueryOptions
    ) {
        return LiveSession.create(data, {
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
    }

    findActiveLiveByCourseId(
        courseId: number,
        options?: LiveQueryOptions
    ) {
        return LiveSession.findOne({
            where: {
                courseId,
                status: "LIVE"
            },
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    findLiveByUuid(uuid: string, options?: LiveQueryOptions) {
        return LiveSession.findOne({
            where: { uuid },
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    findLiveDetailsByUuid(uuid: string) {
        return LiveSession.findOne({
            where: { uuid },
            include: [courseInclude, teacherInclude]
        });
    }

    findActiveLivesForAdmin() {
        return LiveSession.findAll({
            where: { status: "LIVE" },
            include: [courseInclude, teacherInclude],
            order: [
                ["startedAt", "DESC"],
                ["id", "DESC"]
            ]
        });
    }

    findActiveLivesForTeacher(teacherId: number) {
        return LiveSession.findAll({
            where: {
                teacherId,
                status: "LIVE"
            },
            include: [courseInclude, teacherInclude],
            order: [
                ["startedAt", "DESC"],
                ["id", "DESC"]
            ]
        });
    }

    async findActiveLivesForLearner(learnerId: number) {
        const enrollments = await Enrollment.findAll({
            where: { learnerId },
            attributes: ["courseId"]
        });

        const enrolledCourseIds = enrollments.map(
            (e) => e.get("courseId") as number
        );

        if (enrolledCourseIds.length === 0) {
            return [];
        }

        return LiveSession.findAll({
            where: {
                status: "LIVE",
                courseId: {
                    [Op.in]: enrolledCourseIds
                }
            },
            include: [courseInclude, teacherInclude],
            order: [
                ["startedAt", "DESC"],
                ["id", "DESC"]
            ]
        });
    }

    findJoinRequestBySessionAndUser(
        liveSessionId: number,
        userId: number,
        options?: LiveQueryOptions
    ) {
        return LiveJoinRequest.findOne({
            where: { liveSessionId, userId },
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    createJoinRequest(
        data: CreateLiveJoinRequestData,
        options?: LiveQueryOptions
    ) {
        return LiveJoinRequest.create(data, {
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
    }

    findJoinRequestsByLiveSessionId(liveSessionId: number) {
        return LiveJoinRequest.findAll({
            where: { liveSessionId },
            include: [
                {
                    model: User,
                    as: "user",
                    attributes: ["id", "uuid", "firstName", "lastName", "email"]
                }
            ],
            order: [
                ["requestedAt", "ASC"],
                ["id", "ASC"]
            ]
        });
    }

    findJoinRequestByUuidAndSession(
        requestUuid: string,
        liveSessionId: number,
        options?: LiveQueryOptions
    ) {
        return LiveJoinRequest.findOne({
            where: {
                uuid: requestUuid,
                liveSessionId
            },
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    createGuestRequest(
        data: CreateLiveGuestRequestData,
        options?: LiveQueryOptions
    ) {
        return LiveGuestRequest.create(data, {
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
    }

    findGuestRequestsByLiveSessionId(liveSessionId: number) {
        return LiveGuestRequest.findAll({
            where: { liveSessionId },
            order: [
                ["requestedAt", "ASC"],
                ["id", "ASC"]
            ]
        });
    }

    findGuestRequestByUuidAndSession(
        requestUuid: string,
        liveSessionId: number,
        options?: LiveQueryOptions
    ) {
        return LiveGuestRequest.findOne({
            where: {
                uuid: requestUuid,
                liveSessionId
            },
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    findGuestRequestByTokenHashAndSession(
        guestTokenHash: string,
        liveSessionId: number,
        options?: LiveQueryOptions
    ) {
        return LiveGuestRequest.findOne({
            where: {
                guestTokenHash,
                liveSessionId
            },
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    expirePendingGuestRequestsByLiveSessionId(
        liveSessionId: number,
        options?: LiveQueryOptions
    ) {
        return LiveGuestRequest.update(
            { status: "EXPIRED" },
            {
                where: {
                    liveSessionId,
                    status: "PENDING"
                },
                ...(options?.transaction
                    ? { transaction: options.transaction }
                    : {})
            }
        );
    }
}
