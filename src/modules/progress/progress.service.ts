import { UniqueConstraintError, type Transaction } from "sequelize";
import { sequelize } from "../../database/sequelize.js";
import {
    BadRequestError,
    ForbiddenError,
    NotFoundError
} from "../../shared/errors.js";
import type { UserContext } from "../courses/course.service.js";
import type { UpdateProgressInput } from "./progress.schema.js";
import { ProgressRepository } from "./progress.repository.js";

export class ProgressService {
    constructor(
        private readonly progressRepository = new ProgressRepository()
    ) {}

    private async getOwnedEnrollment(
        enrollmentIdOrUuid: number | string,
        learner: UserContext,
        roleErrorMessage: string,
        options?: { transaction?: Transaction }
    ) {
        if (learner.role !== "LEARNER") {
            throw new ForbiddenError(roleErrorMessage);
        }

        const enrollment = options
            ? await this.progressRepository.findEnrollmentById(
                enrollmentIdOrUuid,
                options
            )
            : await this.progressRepository.findEnrollmentById(
                enrollmentIdOrUuid
            );

        if (!enrollment) {
            throw new NotFoundError("Inscription introuvable");
        }

        const internalLearnerId = enrollment.get("learnerId") as number;

        if (internalLearnerId !== learner.userId) {
            throw new ForbiddenError(
                "Cette inscription ne vous appartient pas"
            );
        }

        return enrollment;
    }

    async getEnrollmentProgress(
        enrollmentIdOrUuid: number | string,
        learner: UserContext
    ) {
        const enrollment = await this.getOwnedEnrollment(
            enrollmentIdOrUuid,
            learner,
            "Seuls les apprenants peuvent consulter leur progression"
        );

        const internalEnrollmentId = enrollment.get("id") as number;
        const records =
            await this.progressRepository.findAllByEnrollment(
                internalEnrollmentId
            );

        const progress = records.map((record) => {
            const lesson = record.get("lesson") as {
                get(key: string): unknown;
            } | null;

            return {
                lessonId: record.get("lessonId") as number,
                lessonUuid:
                    (lesson?.get("uuid") as string | undefined) ?? null,
                isCompleted: Boolean(record.get("isCompleted")),
                completedAt:
                    (record.get("completedAt") as Date | null) ?? null
            };
        });

        return {
            enrollmentId: internalEnrollmentId,
            enrollmentUuid: enrollment.get("uuid") as string,
            courseId: enrollment.get("courseId") as number,
            progress
        };
    }

    async updateProgress(
        enrollmentIdOrUuid: number | string,
        lessonIdOrUuid: number | string,
        data: UpdateProgressInput,
        learner: UserContext
    ) {
        return sequelize.transaction(async (transaction) => {
            const enrollment = await this.getOwnedEnrollment(
                enrollmentIdOrUuid,
                learner,
                "Seuls les apprenants peuvent modifier leur progression",
                { transaction }
            );

            const lessonLock =
                await this.progressRepository.findLessonForLock(
                    lessonIdOrUuid,
                    { transaction }
                );

            if (!lessonLock) {
                throw new NotFoundError("Leçon introuvable");
            }

            const lesson =
                await this.progressRepository.findLessonWithModule(
                    lessonIdOrUuid,
                    { transaction }
                );

            if (!lesson) {
                throw new NotFoundError("Leçon introuvable");
            }

            const module = lesson.get("module") as {
                get(key: string): unknown;
            } | null;

            if (!module) {
                throw new NotFoundError("Module de la leçon introuvable");
            }

            const lessonCourseId = module.get("courseId") as number;
            const enrollmentCourseId = enrollment.get("courseId") as number;

            if (lessonCourseId !== enrollmentCourseId) {
                throw new BadRequestError(
                    "Cette leçon ne fait pas partie du cours de cette inscription"
                );
            }

            const internalEnrollmentId = enrollment.get("id") as number;
            const internalLessonId = lesson.get("id") as number;

            const existingProgress =
                await this.progressRepository.findByEnrollmentAndLesson(
                    internalEnrollmentId,
                    internalLessonId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            const completedAt = !data.isCompleted
                ? null
                : existingProgress?.get("isCompleted") === true
                    ? (existingProgress.get("completedAt") as Date | null)
                    : new Date();

            const progressData = {
                isCompleted: data.isCompleted,
                completedAt
            };

            if (existingProgress) {
                return this.progressRepository.update(
                    existingProgress,
                    progressData,
                    { transaction }
                );
            }

            try {
                return await this.progressRepository.create(
                    internalEnrollmentId,
                    internalLessonId,
                    progressData,
                    { transaction }
                );
            } catch (error) {
                if (error instanceof UniqueConstraintError) {
                    const progress =
                        await this.progressRepository.findByEnrollmentAndLesson(
                            internalEnrollmentId,
                            internalLessonId,
                            { transaction, lock: transaction.LOCK.UPDATE }
                        );

                    if (progress) {
                        return this.progressRepository.update(
                            progress,
                            progressData,
                            { transaction }
                        );
                    }
                }

                throw error;
            }
        });
    }
}
