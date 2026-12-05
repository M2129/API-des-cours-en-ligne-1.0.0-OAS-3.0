import { z } from "zod";
import { BadRequestError } from "../../shared/errors.js";
import { idOrUuidSchema } from "../../shared/uuid.js";

export const courseIdSchema = idOrUuidSchema;
export const moduleIdSchema = idOrUuidSchema;

export const courseIdParamSchema = z.object({
    id: courseIdSchema
});

export const moduleIdParamSchema = z.object({
    moduleId: moduleIdSchema
});

export const lessonIdParamSchema = z.object({
    lessonId: idOrUuidSchema
});

export const courseCategoryEnum = z.enum(["Dev", "Data", "other"]);
export type CourseCategory = z.infer<typeof courseCategoryEnum>;

export function resolveCategory(val: unknown): CourseCategory | undefined {
    if (val === undefined || val === null || val === "") return undefined;
    const str = String(val).trim().toLowerCase();
    if (str === "1" || str === "dev") return "Dev";
    if (str === "2" || str === "data") return "Data";
    if (str === "3" || str === "other") return "other";
    if (val === "Dev" || val === "Data" || val === "other") return val as CourseCategory;
    throw new BadRequestError(
        "Catégorie invalide. Les catégories valides sont : 1 (Dev), 2 (Data), 3 (other)."
    );
}

export const courseCategorySchema = z.preprocess(
    (val) => {
        if (val === undefined || val === null || val === "") return undefined;
        const str = String(val).trim().toLowerCase();
        if (str === "1" || str === "dev") return "Dev";
        if (str === "2" || str === "data") return "Data";
        if (str === "3" || str === "other") return "other";
        return val;
    },
    courseCategoryEnum
);

export const courseLevelEnum = z.enum(["starter", "intermediare", "advanced"]);
export type CourseLevel = z.infer<typeof courseLevelEnum>;

export const courseLevelSchema = z.preprocess((val) => {
    if (val === undefined || val === null || val === "") return undefined;
    if (typeof val === "string") {
        const lower = val.trim().toLowerCase();
        if (lower === "") return undefined;
        if (lower === "intermédiaire") return "intermediare";
        return lower;
    }
    return val;
}, courseLevelEnum);

export const courseSortEnum = z.enum(["recent", "oldest", "title"]);
export type CourseSort = z.infer<typeof courseSortEnum>;

export const courseSortSchema = z.preprocess((val) => {
    if (val === undefined || val === null || val === "") return undefined;
    if (typeof val === "string") {
        const lower = val.trim().toLowerCase();
        if (lower === "") return undefined;
        return lower;
    }
    return val;
}, courseSortEnum);

export const createCourseSchema = z.object({
    title: z.string({ message: "Le titre est obligatoire" })
        .trim()
        .min(1, "Le titre est obligatoire")
        .max(255, "Le titre ne peut pas dépasser 255 caractères"),

    description: z.string()
        .trim()
        .optional(),

    summary: z.string()
        .trim()
        .optional(),

    category: courseCategorySchema
        .optional(),

    level: courseLevelSchema
        .optional()
});

export const testCourseSchema = z.object({
    title: z.string({ message: "Le titre est obligatoire" })
        .trim()
        .min(1, "Le titre est obligatoire")
        .max(255, "Le titre ne peut pas dépasser 255 caractères"),

    description: z.string()
        .trim()
        .optional(),

    category: courseCategorySchema
        .optional()
});

export const updateCourseSchema = z.object({
    title: z.string()
        .trim()
        .min(1, "Le titre ne peut pas être vide")
        .max(255, "Le titre ne peut pas dépasser 255 caractères")
        .optional(),

    description: z.string()
        .trim()
        .optional(),

    summary: z.string()
        .trim()
        .optional(),

    category: courseCategorySchema
        .optional(),

    level: courseLevelSchema
        .optional(),

    status: z.never({
        message: "Le statut ne peut pas être modifié via cette route"
    }).optional()
}).refine(
    (data) =>
        data.title !== undefined ||
        data.description !== undefined ||
        data.summary !== undefined ||
        data.category !== undefined ||
        data.level !== undefined,
    {
        message: "Au moins un champ doit être fourni"
    }
);

export const testCourseIdParamSchema = z
    .object({
        idCours: z
            .string({ message: "L'identifiant du cours doit être un UUID valide" })
            .uuid({ message: "L'identifiant du cours doit être un UUID valide" })
            .optional(),
        id: z
            .string({ message: "L'identifiant du cours doit être un UUID valide" })
            .uuid({ message: "L'identifiant du cours doit être un UUID valide" })
            .optional()
    })
    .refine((data) => data.idCours !== undefined || data.id !== undefined, {
        message: "L'identifiant du cours doit être un UUID valide"
    });

export const updateTestCourseSchema = z
    .object({
        title: z
            .string({ message: "Le titre doit être une chaîne de caractères" })
            .trim()
            .min(1, "Le titre ne peut pas être vide")
            .max(255, "Le titre ne peut pas dépasser 255 caractères")
            .optional(),

        description: z
            .string({ message: "La description doit être une chaîne de caractères" })
            .trim()
            .optional(),

        summary: z
            .string({ message: "Le résumé doit être une chaîne de caractères" })
            .trim()
            .optional(),

        level: z.preprocess((val) => {
            if (typeof val === "string") {
                const lower = val.trim().toLowerCase();
                if (lower === "intermédiaire") return "intermediare";
                return lower;
            }
            return val;
        }, courseLevelEnum).optional()
    })
    .strict()
    .superRefine((data, ctx) => {
        const keys = Object.keys(data).filter(
            (key) => data[key as keyof typeof data] !== undefined
        );
        if (keys.length < 1) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Au moins un champ doit être modifié"
            });
        }
        if (keys.length > 3) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Au maximum 3 champs peuvent être modifiés"
            });
        }
    });

export type UpdateTestCourseInput = z.infer<typeof updateTestCourseSchema>;

export const createModuleSchema = z.object({
    title: z.string({ message: "Le titre du module est obligatoire" })
        .trim()
        .min(1, "Le titre du module est obligatoire")
        .max(255, "Le titre ne peut pas dépasser 255 caractères"),

    description: z.string()
        .trim()
        .optional(),

    position: z.number({ message: "La position doit être un nombre" })
        .int("La position doit être un entier")
        .positive("La position doit être un entier strictement positif")
        .optional()
});

export const updateModuleSchema = z.object({
    title: z.string()
        .trim()
        .min(1, "Le titre du module ne peut pas être vide")
        .max(255, "Le titre ne peut pas dépasser 255 caractères")
        .optional(),

    description: z.string()
        .trim()
        .nullable()
        .optional()
}).refine(
    (data) => data.title !== undefined || data.description !== undefined,
    {
        message: "Au moins un champ (titre ou description) doit être fourni"
    }
);

export const createLessonSchema = z.object({
    title: z.string({ message: "Le titre de la leçon est obligatoire" })
        .trim()
        .min(1, "Le titre de la leçon est obligatoire")
        .max(255, "Le titre ne peut pas dépasser 255 caractères"),

    content: z.string({ message: "Le contenu de la leçon est obligatoire" })
        .trim()
        .min(1, "Le contenu de la leçon est obligatoire"),

    position: z.number({ message: "La position doit être un nombre" })
        .int("La position doit être un entier")
        .positive("La position doit être un entier strictement positif")
        .optional()
});

export const updateLessonSchema = z.object({
    title: z.string()
        .trim()
        .min(1, "Le titre de la leçon ne peut pas être vide")
        .max(255, "Le titre ne peut pas dépasser 255 caractères")
        .optional(),

    content: z.string()
        .trim()
        .min(1, "Le contenu de la leçon ne peut pas être vide")
        .optional()
}).refine(
    (data) => data.title !== undefined || data.content !== undefined,
    {
        message: "Au moins un champ (titre ou contenu) doit être fourni"
    }
);

export const reorderModulesSchema = z.object({
    moduleIds: z
        .array(idOrUuidSchema, {
            message: "moduleIds doit être un tableau d'identifiants valides"
        })
        .min(1, "moduleIds doit contenir au moins un identifiant")
});

export const reorderLessonsSchema = z.object({
    lessonIds: z
        .array(idOrUuidSchema, {
            message: "lessonIds doit être un tableau d'identifiants valides"
        })
        .min(1, "lessonIds doit contenir au moins un identifiant")
});

export const paginationSchema = z.object({
    page: z.coerce
        .number({ message: "La page doit être un nombre" })
        .int("La page doit être un entier")
        .positive("La page doit être un entier strictement positif")
        .optional()
        .default(1),

    limit: z.coerce
        .number({ message: "La limite doit être un nombre" })
        .int("La limite doit être un entier")
        .positive("La limite doit être un entier strictement positif")
        .max(100, "La limite ne peut pas dépasser 100")
        .optional()
        .default(10)
});

export const listCoursesQuerySchema = paginationSchema.extend({
    search: z.string().optional(),
    q: z.string().optional(),
    category: courseCategorySchema.optional(),
    level: courseLevelSchema.optional(),
    sort: courseSortSchema.optional()
});

export type PaginationInput = z.infer<typeof paginationSchema>;
export type ListCoursesQueryInput = z.infer<typeof listCoursesQuerySchema>;
export type CourseIdParam = z.infer<typeof courseIdParamSchema>;
export type ModuleIdParam = z.infer<typeof moduleIdParamSchema>;
export type LessonIdParam = z.infer<typeof lessonIdParamSchema>;
export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;
export type CreateModuleInput = z.infer<typeof createModuleSchema>;
export type UpdateModuleInput = z.infer<typeof updateModuleSchema>;
export type CreateLessonInput = z.infer<typeof createLessonSchema>;
export type UpdateLessonInput = z.infer<typeof updateLessonSchema>;
export type ReorderModulesInput = z.infer<typeof reorderModulesSchema>;
export type ReorderLessonsInput = z.infer<typeof reorderLessonsSchema>;
