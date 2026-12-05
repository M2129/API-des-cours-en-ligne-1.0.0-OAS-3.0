import { z } from "zod";

export const confirmAttendanceBodySchema = z
    .object({})
    .optional()
    .default({});

export type ConfirmAttendanceBodyInput = z.infer<
    typeof confirmAttendanceBodySchema
>;
