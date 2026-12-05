import type { Transaction } from "sequelize";
import { LiveQuiz, LiveQuizResponse } from "../../database/models.js";

export type QuizQueryOptions = {
    transaction?: Transaction;
    lock?: Transaction["LOCK"]["UPDATE"];
};

export type CreateLiveQuizData = {
    uuid: string;
    liveSessionId: number;
    createdBy: number;
    question: string;
    optionsJson: string[];
    correctOptionIndex: number;
    status: "OPEN" | "CLOSED";
    resultsPublished: boolean;
    openedAt: Date;
};

export type CreateLiveQuizResponseData = {
    uuid: string;
    liveQuizId: number;
    userId: number;
    selectedOptionIndex: number;
    isCorrect: boolean;
    respondedAt: Date;
};

export class LiveQuizRepository {
    findOpenQuizByLiveSessionId(
        liveSessionId: number,
        options?: QuizQueryOptions
    ) {
        return LiveQuiz.findOne({
            where: {
                liveSessionId,
                status: "OPEN"
            },
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    createQuiz(data: CreateLiveQuizData, options?: QuizQueryOptions) {
        return LiveQuiz.create(data, {
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
    }

    findQuizzesByLiveSessionId(liveSessionId: number) {
        return LiveQuiz.findAll({
            where: { liveSessionId },
            order: [
                ["openedAt", "DESC"],
                ["id", "DESC"]
            ]
        });
    }

    findQuizByUuidAndSession(
        uuid: string,
        liveSessionId: number,
        options?: QuizQueryOptions
    ) {
        return LiveQuiz.findOne({
            where: { uuid, liveSessionId },
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    findResponseByQuizAndUser(
        liveQuizId: number,
        userId: number,
        options?: QuizQueryOptions
    ) {
        return LiveQuizResponse.findOne({
            where: { liveQuizId, userId },
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    createResponse(
        data: CreateLiveQuizResponseData,
        options?: QuizQueryOptions
    ) {
        return LiveQuizResponse.create(data, {
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
    }

    findResponsesByQuizId(liveQuizId: number, options?: QuizQueryOptions) {
        return LiveQuizResponse.findAll({
            where: { liveQuizId },
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
    }
}
