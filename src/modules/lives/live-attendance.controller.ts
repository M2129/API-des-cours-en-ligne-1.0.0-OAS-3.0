import type { Request, Response } from "express";
import { sendSuccess } from "../../shared/api-response.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { LiveAttendanceService } from "./live-attendance.service.js";

function extractPublicTokenHeader(req: Request): string | undefined {
    const headerVal = req.headers["x-live-public-token"];
    if (typeof headerVal === "string" && headerVal.trim() !== "") {
        return headerVal.trim();
    }
    return undefined;
}

export class LiveAttendanceController {
    constructor(
        private readonly attendanceService = new LiveAttendanceService()
    ) {}

    getAttendance = asyncHandler(async (req: Request, res: Response) => {
        const uuid = (req.validated?.params as { uuid: string }).uuid;
        const result = await this.attendanceService.getAttendance(
            uuid,
            extractPublicTokenHeader(req),
            req.auth!
        );
        return sendSuccess(res, result, 200);
    });

    confirmAttendance = asyncHandler(async (req: Request, res: Response) => {
        const uuid = (req.validated?.params as { uuid: string }).uuid;
        const result = await this.attendanceService.confirmAttendance(
            uuid,
            extractPublicTokenHeader(req),
            req.auth!
        );
        return sendSuccess(res, result, 201);
    });
}

export const liveAttendanceController = new LiveAttendanceController();
