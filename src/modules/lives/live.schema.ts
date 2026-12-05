import { z } from "zod";
import { idOrUuidSchema } from "../../shared/uuid.js";

export const liveAccessModeEnum = z.enum([
    "ENROLLED_ONLY",
    "PUBLIC_DIRECT",
    "PUBLIC_WAITING_ROOM"
]);
export type LiveAccessMode = z.infer<typeof liveAccessModeEnum>;

export const liveSessionStatusEnum = z.enum(["LIVE", "ENDED"]);
export type LiveSessionStatus = z.infer<typeof liveSessionStatusEnum>;

export const liveJoinRequestStatusEnum = z.enum([
    "PENDING",
    "APPROVED",
    "REJECTED"
]);
export type LiveJoinRequestStatus = z.infer<typeof liveJoinRequestStatusEnum>;

export const liveGuestRequestStatusEnum = z.enum([
    "PENDING",
    "APPROVED",
    "REJECTED",
    "REVOKED",
    "EXPIRED"
]);
export type LiveGuestRequestStatus = z.infer<
    typeof liveGuestRequestStatusEnum
>;

export const startLiveSchema = z.object({
    courseId: idOrUuidSchema,
    title: z
        .string({ message: "Le titre doit être une chaîne de caractères" })
        .trim()
        .min(1, "Le titre ne peut pas être vide")
        .max(255, "Le titre ne peut pas dépasser 255 caractères")
        .optional(),
    accessMode: liveAccessModeEnum.default("ENROLLED_ONLY")
});

export const liveUuidParamSchema = z.object({
    uuid: z
        .string({ message: "L'identifiant du live doit être un UUID valide" })
        .uuid("L'identifiant du live doit être un UUID valide")
});

export const liveRequestParamSchema = z.object({
    uuid: z
        .string({ message: "L'identifiant du live doit être un UUID valide" })
        .uuid("L'identifiant du live doit être un UUID valide"),
    requestUuid: z
        .string({ message: "L'identifiant de la demande doit être un UUID valide" })
        .uuid("L'identifiant de la demande doit être un UUID valide")
});

export const joinLiveSchema = z
    .object({
        publicToken: z
            .string({ message: "Le jeton public doit être une chaîne de caractères" })
            .trim()
            .min(1, "Le jeton public ne peut pas être vide")
            .optional()
    })
    .optional()
    .default({});

export const reviewJoinRequestSchema = z.object({
    decision: z.enum(["APPROVED", "REJECTED", "REVOKED"], {
        message: "La décision doit être APPROVED, REJECTED ou REVOKED"
    })
});

export const guestJoinSchema = z
    .object({})
    .strict()
    .optional()
    .default({});

export const togglePublicLinkSchema = z.object({
    enabled: z.boolean({
        message: "Le champ enabled doit être un booléen"
    })
});

export type StartLiveInput = z.infer<typeof startLiveSchema>;
export type JoinLiveInput = z.infer<typeof joinLiveSchema>;
export type ReviewJoinRequestInput = z.infer<typeof reviewJoinRequestSchema>;
export type TogglePublicLinkInput = z.infer<typeof togglePublicLinkSchema>;
