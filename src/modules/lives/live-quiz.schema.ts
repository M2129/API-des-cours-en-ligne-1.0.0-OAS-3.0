import { z } from "zod";

export const liveQuizParamSchema = z.object({
    uuid: z
        .string({ message: "L'identifiant du live doit être un UUID valide" })
        .uuid("L'identifiant du live doit être un UUID valide"),
    quizUuid: z
        .string({ message: "L'identifiant du QCM doit être un UUID valide" })
        .uuid("L'identifiant du QCM doit être un UUID valide")
});

export const createLiveQuizSchema = z
    .object({
        question: z
            .string({ message: "La question est obligatoire" })
            .trim()
            .min(1, "La question est obligatoire")
            .max(500, "La question ne peut pas dépasser 500 caractères"),
        options: z
            .array(
                z
                    .string({ message: "Chaque proposition doit être une chaîne" })
                    .trim()
                    .min(1, "Une proposition ne peut pas être vide")
                    .max(
                        200,
                        "Chaque proposition ne peut pas dépasser 200 caractères"
                    ),
                { message: "Les propositions sont obligatoires" }
            )
            .min(2, "Un QCM doit contenir au moins 2 propositions")
            .max(6, "Un QCM ne peut pas contenir plus de 6 propositions"),
        correctOptionIndex: z
            .number({ message: "L'index de la bonne réponse doit être un nombre" })
            .int("L'index de la bonne réponse doit être un entier")
            .min(0, "L'index de la bonne réponse ne peut pas être négatif")
    })
    .superRefine((data, ctx) => {
        if (data.correctOptionIndex >= data.options.length) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["correctOptionIndex"],
                message:
                    "L'index de la bonne réponse doit correspondre à une proposition existante"
            });
        }
    });

export const respondLiveQuizSchema = z.object({
    selectedOptionIndex: z
        .number({ message: "L'index sélectionné doit être un nombre" })
        .int("L'index sélectionné doit être un entier")
        .min(0, "L'index sélectionné ne peut pas être négatif"),
    publicToken: z
        .string({ message: "Le jeton public doit être une chaîne" })
        .trim()
        .min(1)
        .optional()
});

export type CreateLiveQuizInput = z.infer<typeof createLiveQuizSchema>;
export type RespondLiveQuizInput = z.infer<typeof respondLiveQuizSchema>;
