import type { Request, Response } from "express";
import { sendSuccess } from "../../shared/api-response.js";
import { asyncHandler } from "../../shared/async-handler.js";
import {
    joinLiveSchema,
    reviewJoinRequestSchema,
    startLiveSchema,
    togglePublicLinkSchema
} from "./live.schema.js";
import { LiveService } from "./live.service.js";

export class LiveController {
    constructor(private readonly liveService = new LiveService()) {}

    startLive = asyncHandler(async (req: Request, res: Response) => {
        const data = startLiveSchema.parse(req.validated?.body);
        const result = await this.liveService.startLive(data, req.auth!);
        return sendSuccess(res, result, 201);
    });

    getActiveLives = asyncHandler(async (req: Request, res: Response) => {
        const lives = await this.liveService.getActiveLives(req.auth!);
        return sendSuccess(res, lives, 200);
    });

    getLiveDetails = asyncHandler(async (req: Request, res: Response) => {
        const uuid = (req.validated?.params as { uuid: string }).uuid;
        const live = await this.liveService.getLiveDetails(uuid, req.auth!);
        return sendSuccess(res, live, 200);
    });

    joinLive = asyncHandler(async (req: Request, res: Response) => {
        const uuid = (req.validated?.params as { uuid: string }).uuid;
        const body = joinLiveSchema.parse(req.validated?.body ?? req.body ?? {});
        const headerToken = req.headers["x-live-public-token"];
        const publicToken =
            body.publicToken ??
            (typeof headerToken === "string" && headerToken.trim() !== ""
                ? headerToken.trim()
                : undefined);

        const result = await this.liveService.joinLive(
            uuid,
            publicToken,
            req.auth!
        );
        return sendSuccess(res, result, 200);
    });

    getJoinRequests = asyncHandler(async (req: Request, res: Response) => {
        const uuid = (req.validated?.params as { uuid: string }).uuid;
        const requests = await this.liveService.getJoinRequests(uuid, req.auth!);
        return sendSuccess(res, requests, 200);
    });

    reviewJoinRequest = asyncHandler(async (req: Request, res: Response) => {
        const { uuid, requestUuid } = req.validated?.params as {
            uuid: string;
            requestUuid: string;
        };
        const data = reviewJoinRequestSchema.parse(req.validated?.body);
        const updated = await this.liveService.reviewJoinRequest(
            uuid,
            requestUuid,
            data,
            req.auth!
        );
        return sendSuccess(res, updated, 200);
    });

    togglePublicLink = asyncHandler(async (req: Request, res: Response) => {
        const uuid = (req.validated?.params as { uuid: string }).uuid;
        const data = togglePublicLinkSchema.parse(req.validated?.body);
        const result = await this.liveService.togglePublicLink(
            uuid,
            data.enabled,
            req.auth!
        );
        return sendSuccess(res, result, 200);
    });

    endLive = asyncHandler(async (req: Request, res: Response) => {
        const uuid = (req.validated?.params as { uuid: string }).uuid;
        const result = await this.liveService.endLive(uuid, req.auth!);
        return sendSuccess(res, result, 200);
    });

    requestGuestJoin = asyncHandler(async (req: Request, res: Response) => {
        const uuid = (req.validated?.params as { uuid: string }).uuid;
        const publicToken = req.headers["x-live-public-token"];
        const guestToken = req.headers["x-live-guest-token"];
        const result = await this.liveService.requestGuestJoin(
            uuid,
            typeof publicToken === "string" && publicToken.trim() !== ""
                ? publicToken.trim()
                : undefined,
            typeof guestToken === "string" && guestToken.trim() !== ""
                ? guestToken.trim()
                : undefined
        );
        const status = result.status === "PENDING" && "guestToken" in result ? 201 : 200;
        return sendSuccess(res, result, status);
    });

    getGuestJoinStatus = asyncHandler(async (req: Request, res: Response) => {
        const { uuid, requestUuid } = req.validated?.params as {
            uuid: string;
            requestUuid: string;
        };
        const guestToken = req.headers["x-live-guest-token"];
        const result = await this.liveService.getGuestJoinStatus(
            uuid,
            requestUuid,
            typeof guestToken === "string" && guestToken.trim() !== ""
                ? guestToken.trim()
                : undefined
        );
        return sendSuccess(res, result, 200);
    });

    revokeGuestRequest = asyncHandler(async (req: Request, res: Response) => {
        const { uuid, requestUuid } = req.validated?.params as {
            uuid: string;
            requestUuid: string;
        };
        const result = await this.liveService.reviewJoinRequest(
            uuid,
            requestUuid,
            { decision: "REVOKED" },
            req.auth!
        );
        return sendSuccess(res, result, 200);
    });
}

export const liveController = new LiveController();
