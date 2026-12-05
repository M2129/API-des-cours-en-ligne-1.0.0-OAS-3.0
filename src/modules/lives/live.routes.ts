import { Router } from "express";
import { authenticate } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/authorize.middleware.js";
import { guestJoinRateLimiter } from "../../middlewares/rateLimiter.middleware.js";
import { validateBody, validateParams } from "../../middlewares/validate.js";
import { liveController } from "./live.controller.js";
import { liveQuizController } from "./live-quiz.controller.js";
import { liveAttendanceController } from "./live-attendance.controller.js";
import { confirmAttendanceBodySchema } from "./live-attendance.schema.js";
import {
    createLiveQuizSchema,
    liveQuizParamSchema,
    respondLiveQuizSchema
} from "./live-quiz.schema.js";
import {
    guestJoinSchema,
    joinLiveSchema,
    liveRequestParamSchema,
    liveUuidParamSchema,
    reviewJoinRequestSchema,
    startLiveSchema,
    togglePublicLinkSchema
} from "./live.schema.js";

const router = Router();

router.post(
    "/",
    authenticate,
    authorize("TEACHER"),
    validateBody(startLiveSchema),
    liveController.startLive
);

router.get("/active", authenticate, liveController.getActiveLives);

router.get(
    "/:uuid",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(liveUuidParamSchema),
    liveController.getLiveDetails
);

router.post(
    "/:uuid/join",
    authenticate,
    validateParams(liveUuidParamSchema),
    validateBody(joinLiveSchema),
    liveController.joinLive
);

router.post(
    "/:uuid/guest-join",
    guestJoinRateLimiter,
    validateParams(liveUuidParamSchema),
    validateBody(guestJoinSchema),
    liveController.requestGuestJoin
);

router.get(
    "/:uuid/guest-requests/:requestUuid/status",
    validateParams(liveRequestParamSchema),
    liveController.getGuestJoinStatus
);

router.post(
    "/:uuid/guest-requests/:requestUuid/revoke",
    authenticate,
    authorize("TEACHER"),
    validateParams(liveRequestParamSchema),
    liveController.revokeGuestRequest
);

router.get(
    "/:uuid/requests",
    authenticate,
    authorize("TEACHER"),
    validateParams(liveUuidParamSchema),
    liveController.getJoinRequests
);

router.patch(
    "/:uuid/requests/:requestUuid",
    authenticate,
    authorize("TEACHER"),
    validateParams(liveRequestParamSchema),
    validateBody(reviewJoinRequestSchema),
    liveController.reviewJoinRequest
);

router.patch(
    "/:uuid/public-link",
    authenticate,
    authorize("TEACHER"),
    validateParams(liveUuidParamSchema),
    validateBody(togglePublicLinkSchema),
    liveController.togglePublicLink
);

router.post(
    "/:uuid/end",
    authenticate,
    authorize("TEACHER"),
    validateParams(liveUuidParamSchema),
    liveController.endLive
);

router.get(
    "/:uuid/quizzes",
    authenticate,
    validateParams(liveUuidParamSchema),
    liveQuizController.listQuizzes
);

router.post(
    "/:uuid/quizzes",
    authenticate,
    authorize("TEACHER"),
    validateParams(liveUuidParamSchema),
    validateBody(createLiveQuizSchema),
    liveQuizController.createQuiz
);

router.post(
    "/:uuid/quizzes/:quizUuid/respond",
    authenticate,
    authorize("LEARNER"),
    validateParams(liveQuizParamSchema),
    validateBody(respondLiveQuizSchema),
    liveQuizController.respondToQuiz
);

router.patch(
    "/:uuid/quizzes/:quizUuid/close",
    authenticate,
    authorize("TEACHER"),
    validateParams(liveQuizParamSchema),
    liveQuizController.closeQuiz
);

router.patch(
    "/:uuid/quizzes/:quizUuid/publish-results",
    authenticate,
    authorize("TEACHER"),
    validateParams(liveQuizParamSchema),
    liveQuizController.publishResults
);

router.get(
    "/:uuid/attendance",
    authenticate,
    validateParams(liveUuidParamSchema),
    liveAttendanceController.getAttendance
);

router.post(
    "/:uuid/attendance/confirm",
    authenticate,
    authorize("LEARNER"),
    validateParams(liveUuidParamSchema),
    validateBody(confirmAttendanceBodySchema),
    liveAttendanceController.confirmAttendance
);

export default router;
