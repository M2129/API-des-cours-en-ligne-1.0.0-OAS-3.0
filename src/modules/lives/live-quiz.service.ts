import { randomUUID } from "node:crypto";
import { UniqueConstraintError, type Transaction } from "sequelize";
import { sequelize } from "../../database/sequelize.js";
import {
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError
} from "../../shared/errors.js";
import type { UserContext } from "../courses/course.service.js";
import { EnrollmentRepository } from "../enrollments/enrollment.repository.js";
import { LiveQuizRepository } from "./live-quiz.repository.js";
import type {
    CreateLiveQuizInput,
    RespondLiveQuizInput
} from "./live-quiz.schema.js";
import { LiveRepository } from "./live.repository.js";
import type { LiveAccessMode } from "./live.schema.js";
import { verifyPublicToken } from "./live.service.js";

export type QuizStats = {
    totalResponses: number;
    correctCount: number;
    correctRate: number;
    optionCounts: number[];
};

function parseOptions(raw: unknown): string[] {
    if (Array.isArray(raw)) {
        return raw.map(String);
    }
    if (typeof raw === "string") {
        return JSON.parse(raw) as string[];
    }
    return [];
}

function computeQuizStats(
    optionsCount: number,
    responses: Array<{ get(key: string): unknown }>
): QuizStats {
    const optionCounts = Array.from({ length: optionsCount }, () => 0);
    let correctCount = 0;

    for (const r of responses) {
        const idx = r.get("selectedOptionIndex") as number;
        if (idx >= 0 && idx < optionCounts.length) {
            optionCounts[idx] = (optionCounts[idx] ?? 0) + 1;
        }
        if (Boolean(r.get("isCorrect"))) {
            correctCount++;
        }
    }

    const totalResponses = responses.length;
    const correctRate =
        totalResponses > 0
            ? Math.round((correctCount / totalResponses) * 10000) / 100
            : 0;

    return {
        totalResponses,
        correctCount,
        correctRate,
        optionCounts
    };
}

function formatQuizDto(
    quiz: { get(key: string): unknown },
    options: {
        includeAnswer: boolean;
        stats?: QuizStats | undefined;
        myResponse?: { get(key: string): unknown } | null | undefined;
    }
) {
    const opts = parseOptions(quiz.get("optionsJson"));
    const base = {
        id: quiz.get("id") as number,
        uuid: quiz.get("uuid") as string,
        liveSessionId: quiz.get("liveSessionId") as number,
        createdBy: quiz.get("createdBy") as number,
        question: quiz.get("question") as string,
        options: opts,
        status: quiz.get("status") as "OPEN" | "CLOSED",
        resultsPublished: Boolean(quiz.get("resultsPublished")),
        openedAt: quiz.get("openedAt") as Date,
        closedAt: (quiz.get("closedAt") as Date | null) ?? null
    };

    const myResp = options.myResponse
        ? {
              uuid: options.myResponse.get("uuid") as string,
              selectedOptionIndex: options.myResponse.get(
                  "selectedOptionIndex"
              ) as number,
              respondedAt: options.myResponse.get("respondedAt") as Date,
              ...(options.includeAnswer
                  ? { isCorrect: Boolean(options.myResponse.get("isCorrect")) }
                  : {})
          }
        : null;

    return {
        ...base,
        ...(options.includeAnswer
            ? { correctOptionIndex: quiz.get("correctOptionIndex") as number }
            : {}),
        ...(options.stats !== undefined ? { stats: options.stats } : {}),
        ...(options.myResponse !== undefined ? { myResponse: myResp } : {})
    };
}

export class LiveQuizService {
    constructor(
        private readonly quizRepository = new LiveQuizRepository(),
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
                    "Vous devez être inscrit à ce cours pour accéder aux QCM de ce live"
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

        // PUBLIC_WAITING_ROOM : l'apprenant doit avoir une demande APPROVED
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

    async listQuizzes(
        liveUuid: string,
        publicToken: string | undefined,
        user: UserContext
    ) {
        const live = await this.liveRepository.findLiveByUuid(liveUuid);
        if (!live) {
            throw new NotFoundError("Session live introuvable");
        }

        const liveId = live.get("id") as number;
        const teacherId = live.get("teacherId") as number;
        const isOwnerTeacher =
            user.role === "TEACHER" && teacherId === user.userId;
        const isAdmin = user.role === "ADMIN";

        if (user.role === "TEACHER" && !isOwnerTeacher) {
            throw new ForbiddenError(
                "Vous ne pouvez consulter que les QCM de vos propres lives"
            );
        }

        if (user.role === "LEARNER") {
            await this.assertLearnerLiveAccess(live, user.userId, publicToken);
        }

        const quizzes =
            await this.quizRepository.findQuizzesByLiveSessionId(liveId);

        return Promise.all(
            quizzes.map(async (quiz) => {
                const quizId = quiz.get("id") as number;
                const opts = parseOptions(quiz.get("optionsJson"));
                const resultsPublished = Boolean(quiz.get("resultsPublished"));
                const status = quiz.get("status") as "OPEN" | "CLOSED";

                if (isOwnerTeacher || isAdmin) {
                    const responses =
                        await this.quizRepository.findResponsesByQuizId(quizId);
                    const stats = computeQuizStats(opts.length, responses);
                    return formatQuizDto(quiz, {
                        includeAnswer: true,
                        stats
                    });
                }

                const myResponse =
                    await this.quizRepository.findResponseByQuizAndUser(
                        quizId,
                        user.userId
                    );
                const canSeeResults = status === "CLOSED" && resultsPublished;
                const stats = canSeeResults
                    ? computeQuizStats(
                          opts.length,
                          await this.quizRepository.findResponsesByQuizId(quizId)
                      )
                    : undefined;

                return formatQuizDto(quiz, {
                    includeAnswer: canSeeResults,
                    stats,
                    myResponse: myResponse ?? null
                });
            })
        );
    }

    async createQuiz(
        liveUuid: string,
        data: CreateLiveQuizInput,
        user: UserContext
    ) {
        if (user.role !== "TEACHER") {
            throw new ForbiddenError(
                "Seul l'enseignant propriétaire peut créer un QCM"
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
                    "Vous ne pouvez créer un QCM que pour vos propres lives"
                );
            }

            if ((live.get("status") as string) !== "LIVE") {
                throw new ConflictError("Ce live est terminé");
            }

            const liveId = live.get("id") as number;
            const existingOpen =
                await this.quizRepository.findOpenQuizByLiveSessionId(liveId, {
                    transaction,
                    lock: transaction.LOCK.UPDATE
                });

            if (existingOpen) {
                throw new ConflictError(
                    "Un QCM est déjà ouvert pour ce live"
                );
            }

            const created = await this.quizRepository.createQuiz(
                {
                    uuid: randomUUID(),
                    liveSessionId: liveId,
                    createdBy: user.userId,
                    question: data.question,
                    optionsJson: data.options,
                    correctOptionIndex: data.correctOptionIndex,
                    status: "OPEN",
                    resultsPublished: false,
                    openedAt: new Date()
                },
                { transaction }
            );

            return formatQuizDto(created, {
                includeAnswer: true,
                stats: computeQuizStats(data.options.length, [])
            });
        });
    }

    async respondToQuiz(
        liveUuid: string,
        quizUuid: string,
        data: RespondLiveQuizInput,
        publicTokenHeader: string | undefined,
        user: UserContext
    ) {
        if (user.role !== "LEARNER") {
            throw new ForbiddenError(
                "Seul un apprenant autorisé peut répondre à un QCM"
            );
        }

        const effectivePublicToken = data.publicToken ?? publicTokenHeader;

        return sequelize.transaction(async (transaction) => {
            const live = await this.liveRepository.findLiveByUuid(liveUuid, {
                transaction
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
                effectivePublicToken,
                transaction
            );

            const liveId = live.get("id") as number;
            const quiz = await this.quizRepository.findQuizByUuidAndSession(
                quizUuid,
                liveId,
                { transaction, lock: transaction.LOCK.UPDATE }
            );

            if (!quiz) {
                throw new NotFoundError("QCM introuvable pour ce live");
            }

            if ((quiz.get("status") as string) !== "OPEN") {
                throw new ConflictError("Ce QCM est clôturé");
            }

            const options = parseOptions(quiz.get("optionsJson"));
            if (
                data.selectedOptionIndex < 0 ||
                data.selectedOptionIndex >= options.length
            ) {
                throw new BadRequestError(
                    "L'index sélectionné ne correspond à aucune proposition"
                );
            }

            const quizId = quiz.get("id") as number;
            const existingResponse =
                await this.quizRepository.findResponseByQuizAndUser(
                    quizId,
                    user.userId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            if (existingResponse) {
                throw new ConflictError("Vous avez déjà répondu à ce QCM");
            }

            const correctOptionIndex = quiz.get("correctOptionIndex") as number;
            const isCorrect = data.selectedOptionIndex === correctOptionIndex;

            try {
                const created = await this.quizRepository.createResponse(
                    {
                        uuid: randomUUID(),
                        liveQuizId: quizId,
                        userId: user.userId,
                        selectedOptionIndex: data.selectedOptionIndex,
                        isCorrect,
                        respondedAt: new Date()
                    },
                    { transaction }
                );

                // Avant publication, ne jamais divulguer isCorrect ni correctOptionIndex
                return {
                    uuid: created.get("uuid") as string,
                    liveQuizId: quizId,
                    selectedOptionIndex: created.get(
                        "selectedOptionIndex"
                    ) as number,
                    respondedAt: created.get("respondedAt") as Date
                };
            } catch (error) {
                if (error instanceof UniqueConstraintError) {
                    throw new ConflictError("Vous avez déjà répondu à ce QCM");
                }
                throw error;
            }
        });
    }

    async closeQuiz(
        liveUuid: string,
        quizUuid: string,
        user: UserContext
    ) {
        if (user.role !== "TEACHER") {
            throw new ForbiddenError(
                "Seul l'enseignant propriétaire peut clôturer un QCM"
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
                    "Vous ne pouvez clôturer que les QCM de vos propres lives"
                );
            }

            const quiz = await this.quizRepository.findQuizByUuidAndSession(
                quizUuid,
                live.get("id") as number,
                { transaction, lock: transaction.LOCK.UPDATE }
            );

            if (!quiz) {
                throw new NotFoundError("QCM introuvable pour ce live");
            }

            if ((quiz.get("status") as string) === "CLOSED") {
                throw new ConflictError("Ce QCM est déjà clôturé");
            }

            await quiz.update(
                {
                    status: "CLOSED",
                    closedAt: new Date()
                },
                { transaction }
            );

            const responses = await this.quizRepository.findResponsesByQuizId(
                quiz.get("id") as number,
                { transaction }
            );
            const opts = parseOptions(quiz.get("optionsJson"));

            return formatQuizDto(quiz, {
                includeAnswer: true,
                stats: computeQuizStats(opts.length, responses)
            });
        });
    }

    async publishResults(
        liveUuid: string,
        quizUuid: string,
        user: UserContext
    ) {
        if (user.role !== "TEACHER") {
            throw new ForbiddenError(
                "Seul l'enseignant propriétaire peut publier les résultats d'un QCM"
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
                    "Vous ne pouvez publier que les résultats de vos propres lives"
                );
            }

            const quiz = await this.quizRepository.findQuizByUuidAndSession(
                quizUuid,
                live.get("id") as number,
                { transaction, lock: transaction.LOCK.UPDATE }
            );

            if (!quiz) {
                throw new NotFoundError("QCM introuvable pour ce live");
            }

            if ((quiz.get("status") as string) !== "CLOSED") {
                throw new BadRequestError(
                    "Le QCM doit être clôturé avant de publier les résultats"
                );
            }

            await quiz.update({ resultsPublished: true }, { transaction });

            const responses = await this.quizRepository.findResponsesByQuizId(
                quiz.get("id") as number,
                { transaction }
            );
            const opts = parseOptions(quiz.get("optionsJson"));

            return formatQuizDto(quiz, {
                includeAnswer: true,
                stats: computeQuizStats(opts.length, responses)
            });
        });
    }
}
