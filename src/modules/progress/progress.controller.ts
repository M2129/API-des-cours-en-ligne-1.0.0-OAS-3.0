import type { Request, Response } from "express";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import { isUuid } from "../../shared/uuid.js";
import { ProgressService } from "./progress.service.js";
import type {
    EnrollmentProgressParams,
    ProgressParams,
    UpdateProgressInput
} from "./progress.schema.js";

function normalizeIdOrUuid(raw: number | string): number | string {
    if (typeof raw === "string" && !isUuid(raw) && /^[1-9]\d*$/.test(raw)) {
        return Number(raw);
    }
    return raw;
}

export class ProgressController {
    constructor(
        private readonly progressService = new ProgressService()
    ) {}

    getEnrollmentProgress = asyncHandler(async (req: Request, res: Response) => {
        const params =
            (req.validated?.params as EnrollmentProgressParams | undefined) ??
            (req.params as unknown as EnrollmentProgressParams);
        const enrollmentId = normalizeIdOrUuid(params.enrollmentId);

        const result = await this.progressService.getEnrollmentProgress(
            enrollmentId,
            req.auth!
        );

        return sendSuccess(res, result);
    });

    updateProgress = asyncHandler(async (req: Request, res: Response) => {
        const params = (req.validated?.params as ProgressParams | undefined) ?? (req.params as unknown as ProgressParams);
        const enrollmentId = normalizeIdOrUuid(params.enrollmentId);
        const lessonId = normalizeIdOrUuid(params.lessonId);

        const data = (req.validated?.body as UpdateProgressInput | undefined) ?? (req.body as UpdateProgressInput);

        const progress = await this.progressService.updateProgress(
            enrollmentId,
            lessonId,
            data,
            req.auth!
        );

        return sendSuccess(res, progress);
    });
}

export const progressController = new ProgressController();

export const getEnrollmentProgress = progressController.getEnrollmentProgress;
export const updateProgress = progressController.updateProgress;
