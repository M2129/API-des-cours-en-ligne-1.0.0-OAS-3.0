import type { Transaction } from "sequelize";
import {
    Enrollment,
    Lesson,
    LessonProgress,
    Module
} from "../../database/models.js";
import { isUuid } from "../../shared/uuid.js";

export type UpdateLessonProgressData = {
    isCompleted: boolean;
    completedAt: Date | null;
};

export class ProgressRepository {
    findEnrollmentById(
        enrollmentId: number | string,
        options?: { transaction?: Transaction }
    ): ReturnType<typeof Enrollment.findByPk> {
        const txOpts = options?.transaction ? { transaction: options.transaction } : {};
        if (isUuid(enrollmentId)) {
            return Enrollment.findOne({ where: { uuid: enrollmentId }, ...txOpts });
        }
        return Enrollment.findByPk(enrollmentId, txOpts);
    }

    findEnrollmentByUuid(
        uuid: string
    ): ReturnType<typeof Enrollment.findOne> {
        return Enrollment.findOne({ where: { uuid } });
    }

    findLessonForLock(
        lessonId: number | string,
        options: { transaction: Transaction }
    ): ReturnType<typeof Lesson.findByPk> {
        const queryOptions = {
            attributes: ["id", "uuid", "moduleId"],
            transaction: options.transaction,
            lock: options.transaction.LOCK.UPDATE
        };

        if (isUuid(lessonId)) {
            return Lesson.findOne({
                where: { uuid: lessonId },
                ...queryOptions
            });
        }

        return Lesson.findByPk(lessonId, queryOptions);
    }

    findLessonWithModule(
        lessonId: number | string,
        options?: { transaction?: Transaction }
    ): ReturnType<typeof Lesson.findByPk> {
        const include = [
            {
                model: Module,
                as: "module",
                attributes: ["id", "courseId"]
            }
        ];
        const txOpts = options?.transaction ? { transaction: options.transaction } : {};

        if (isUuid(lessonId)) {
            return Lesson.findOne({
                where: { uuid: lessonId },
                include,
                ...txOpts
            });
        }

        return Lesson.findByPk(lessonId, {
            include,
            ...txOpts
        });
    }

    findByEnrollmentAndLesson(
        enrollmentId: number,
        lessonId: number,
        options?: { transaction?: Transaction; lock?: any }
    ): ReturnType<typeof LessonProgress.findOne> {
        return LessonProgress.findOne({
            where: {
                enrollmentId,
                lessonId
            },
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    findAllByEnrollment(
        enrollmentId: number
    ): ReturnType<typeof LessonProgress.findAll> {
        return LessonProgress.findAll({
            where: { enrollmentId },
            attributes: ["lessonId", "isCompleted", "completedAt"],
            include: [
                {
                    model: Lesson,
                    as: "lesson",
                    attributes: ["id", "uuid"]
                }
            ],
            order: [["lessonId", "ASC"]]
        });
    }

    create(
        enrollmentId: number,
        lessonId: number,
        data: UpdateLessonProgressData,
        options?: { transaction?: Transaction }
    ): ReturnType<typeof LessonProgress.create> {
        const payload = {
            enrollmentId,
            lessonId,
            isCompleted: data.isCompleted,
            completedAt: data.completedAt
        };
        if (options?.transaction) {
            return LessonProgress.create(payload, { transaction: options.transaction });
        }
        return LessonProgress.create(payload);
    }

    update(
        progress: NonNullable<
            Awaited<ReturnType<typeof LessonProgress.findOne>>
        >,
        data: UpdateLessonProgressData,
        options?: { transaction?: Transaction }
    ) {
        if (options?.transaction) {
            return progress.update(data, { transaction: options.transaction });
        }
        return progress.update(data);
    }
}
