import type { Request, Response } from "express";
import { sendSuccess } from "../../shared/api-response.js";
import { asyncHandler } from "../../shared/async-handler.js";
import {
    createLiveQuizSchema,
    respondLiveQuizSchema
} from "./live-quiz.schema.js";
import { LiveQuizService } from "./live-quiz.service.js";

function extractPublicToken(req: Request): string | undefined {
    const headerVal = req.headers["x-live-public-token"];
    if (typeof headerVal === "string" && headerVal.trim() !== "") {
        return headerVal.trim();
    }
    const queryVal = req.query?.publicToken;
    if (typeof queryVal === "string" && queryVal.trim() !== "") {
        return queryVal.trim();
    }
    return undefined;
}

export class LiveQuizController {
    constructor(private readonly liveQuizService = new LiveQuizService()) {}

    listQuizzes = asyncHandler(async (req: Request, res: Response) => {
        const uuid = (req.validated?.params as { uuid: string }).uuid;
        const quizzes = await this.liveQuizService.listQuizzes(
            uuid,
            extractPublicToken(req),
            req.auth!
        );
        return sendSuccess(res, quizzes, 200);
    });

    createQuiz = asyncHandler(async (req: Request, res: Response) => {
        const uuid = (req.validated?.params as { uuid: string }).uuid;
        const data = createLiveQuizSchema.parse(req.validated?.body);
        const quiz = await this.liveQuizService.createQuiz(uuid, data, req.auth!);
        return sendSuccess(res, quiz, 201);
    });

    respondToQuiz = asyncHandler(async (req: Request, res: Response) => {
        const { uuid, quizUuid } = req.validated?.params as {
            uuid: string;
            quizUuid: string;
        };
        const data = respondLiveQuizSchema.parse(req.validated?.body);
        const response = await this.liveQuizService.respondToQuiz(
            uuid,
            quizUuid,
            data,
            extractPublicToken(req),
            req.auth!
        );
        return sendSuccess(res, response, 201);
    });

    closeQuiz = asyncHandler(async (req: Request, res: Response) => {
        const { uuid, quizUuid } = req.validated?.params as {
            uuid: string;
            quizUuid: string;
        };
        const quiz = await this.liveQuizService.closeQuiz(
            uuid,
            quizUuid,
            req.auth!
        );
        return sendSuccess(res, quiz, 200);
    });

    publishResults = asyncHandler(async (req: Request, res: Response) => {
        const { uuid, quizUuid } = req.validated?.params as {
            uuid: string;
            quizUuid: string;
        };
        const quiz = await this.liveQuizService.publishResults(
            uuid,
            quizUuid,
            req.auth!
        );
        return sendSuccess(res, quiz, 200);
    });
}

export const liveQuizController = new LiveQuizController();
