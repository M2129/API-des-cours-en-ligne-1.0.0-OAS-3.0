import type { Transaction } from "sequelize";
import { LiveAttendance, User } from "../../database/models.js";

export type AttendanceQueryOptions = {
    transaction?: Transaction;
    lock?: Transaction["LOCK"]["UPDATE"];
};

export type CreateLiveAttendanceData = {
    uuid: string;
    liveSessionId: number;
    userId: number;
    confirmedAt: Date;
};

export class LiveAttendanceRepository {
    findBySessionAndUser(
        liveSessionId: number,
        userId: number,
        options?: AttendanceQueryOptions
    ) {
        return LiveAttendance.findOne({
            where: { liveSessionId, userId },
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    createAttendance(
        data: CreateLiveAttendanceData,
        options?: AttendanceQueryOptions
    ) {
        return LiveAttendance.create(data, {
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
    }

    findAllByLiveSessionId(
        liveSessionId: number,
        options?: AttendanceQueryOptions
    ) {
        return LiveAttendance.findAll({
            where: { liveSessionId },
            include: [
                {
                    model: User,
                    as: "user",
                    attributes: ["firstName", "lastName"]
                }
            ],
            order: [
                ["confirmedAt", "ASC"],
                ["id", "ASC"]
            ],
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
    }
}
