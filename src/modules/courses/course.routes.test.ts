import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    verifyToken: vi.fn(),
    findActiveSession: vi.fn(),
    findById: vi.fn(),
    listCourses: vi.fn(),
    createCourse: vi.fn(),
    getCourseById: vi.fn(),
    updateCourse: vi.fn(),
    deleteCourse: vi.fn(),
    publishCourse: vi.fn(),
    addModule: vi.fn(),
    addLesson: vi.fn(),
    updateModule: vi.fn(),
    updateLesson: vi.fn(),
    reorderModules: vi.fn(),
    reorderLessons: vi.fn(),
    deleteLesson: vi.fn(),
    deleteModule: vi.fn(),
    updateTestCourse: vi.fn()
}));

vi.mock("../../shared/token.js", () => ({
    verifyToken: mocks.verifyToken
}));

vi.mock("../auth/refresh-token.repository.js", () => ({
    RefreshTokenRepository: vi.fn(function RefreshTokenRepository() {
        return {
            findActiveSession: mocks.findActiveSession
        };
    })
}));

vi.mock("../users/user.repository.js", () => ({
    UserRepository: vi.fn(function UserRepository() {
        return {
            findById: mocks.findById
        };
    })
}));

vi.mock("./course.service.js", () => ({
    CourseService: vi.fn(function CourseService() {
        return {
            listCourses: mocks.listCourses,
            createCourse: mocks.createCourse,
            getCourseById: mocks.getCourseById,
            updateCourse: mocks.updateCourse,
            deleteCourse: mocks.deleteCourse,
            publishCourse: mocks.publishCourse,
            addModule: mocks.addModule,
            addLesson: mocks.addLesson,
            updateModule: mocks.updateModule,
            updateLesson: mocks.updateLesson,
            reorderModules: mocks.reorderModules,
            reorderLessons: mocks.reorderLessons,
            deleteLesson: mocks.deleteLesson,
            deleteModule: mocks.deleteModule,
            updateTestCourse: mocks.updateTestCourse
        };
    })
}));

import app from "../../app.js";

describe("Course Routes", () => {
    let server: http.Server;
    let baseUrl: string;

    beforeAll(async () => {
        server = http.createServer(app);
        await new Promise<void>((resolve) => {
            server.listen(0, "127.0.0.1", () => resolve());
        });
        const address = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${address.port}`;
    });

    afterAll(async () => {
        await new Promise<void>((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()));
        });
    });

    beforeEach(() => {
        vi.clearAllMocks();
        // Setup authentification par défaut : token valide pour un TEACHER
        mocks.verifyToken.mockReturnValue({
            userId: 10,
            sessionId: "sess-teacher"
        });
        mocks.findActiveSession.mockResolvedValue({});
        mocks.findById.mockResolvedValue({
            get: vi.fn().mockReturnValue("TEACHER")
        });
    });

    describe("1. GET /api/courses", () => {
        it("permet l'accès anonyme (sans Authorization) et retourne 200", async () => {
            mocks.listCourses.mockResolvedValue([{ id: 1, title: "Cours Public" }]);

            const res = await fetch(`${baseUrl}/api/courses`);
            const body = await res.json();

            expect(res.status).toBe(200);
            expect(body).toEqual([{ id: 1, title: "Cours Public" }]);
            expect(mocks.listCourses).toHaveBeenCalledWith(undefined);
        });

        it("permet l'accès avec un token valide et retourne 200 avec req.auth transmis", async () => {
            mocks.listCourses.mockResolvedValue([{ id: 1, title: "Mes cours" }]);

            const res = await fetch(`${baseUrl}/api/courses`, {
                headers: { Authorization: "Bearer teacher-token" }
            });
            const body = await res.json();

            expect(res.status).toBe(200);
            expect(body).toEqual([{ id: 1, title: "Mes cours" }]);
            expect(mocks.listCourses).toHaveBeenCalledWith({
                userId: 10,
                sessionId: "sess-teacher",
                role: "TEACHER"
            });
        });

        it("transmet pagination, recherche, catégorie, niveau et tri à listCourses", async () => {
            const paginated = {
                data: [{ id: 1, title: "Node Starter" }],
                pagination: { page: 2, limit: 5, total: 12, totalPages: 3 }
            };
            mocks.listCourses.mockResolvedValue(paginated);

            const res = await fetch(
                `${baseUrl}/api/courses?page=2&limit=5&search=node&category=Dev&level=starter&sort=title`
            );
            const body = await res.json();

            expect(res.status).toBe(200);
            expect(body).toEqual(paginated);
            expect(mocks.listCourses).toHaveBeenCalledWith(
                undefined,
                { page: 2, limit: 5 },
                { search: "node", category: "Dev", level: "starter", sort: "title" }
            );
        });

        it("rejette 400 si limit > 100, page <= 0, level invalide ou sort invalide", async () => {
            const invalidUrls = [
                `${baseUrl}/api/courses?limit=101`,
                `${baseUrl}/api/courses?page=0`,
                `${baseUrl}/api/courses?level=expert`,
                `${baseUrl}/api/courses?sort=createdAt`,
                `${baseUrl}/api/courses?category=invalid`
            ];

            for (const url of invalidUrls) {
                const res = await fetch(url);
                expect(res.status).toBe(400);
            }
            expect(mocks.listCourses).not.toHaveBeenCalled();
        });
    });

    describe("2. POST /api/courses", () => {
        it("rejette 401 si aucun header Authorization n'est fourni", async () => {
            const res = await fetch(`${baseUrl}/api/courses`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: "Nouveau cours" })
            });

            expect(res.status).toBe(401);
            expect(mocks.createCourse).not.toHaveBeenCalled();
        });

        it("rejette 403 si l'utilisateur a le rôle LEARNER", async () => {
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("LEARNER")
            });

            const res = await fetch(`${baseUrl}/api/courses`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer learner-token"
                },
                body: JSON.stringify({ title: "Nouveau cours" })
            });

            expect(res.status).toBe(403);
            expect(mocks.createCourse).not.toHaveBeenCalled();
        });

        it("rejette 400 si le body est invalide (sans titre)", async () => {
            const res = await fetch(`${baseUrl}/api/courses`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ description: "Desc sans titre" })
            });

            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(mocks.createCourse).not.toHaveBeenCalled();
        });

        it("crée un cours et retourne 201 avec un payload valide pour un TEACHER", async () => {
            const created = { id: 1, title: "Nouveau cours", status: "DRAFT" };
            mocks.createCourse.mockResolvedValue(created);

            const res = await fetch(`${baseUrl}/api/courses`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({
                    title: "Nouveau cours",
                    description: "Description"
                })
            });

            expect(res.status).toBe(201);
            const body = await res.json();
            expect(body).toEqual(created);
            expect(mocks.createCourse).toHaveBeenCalledWith(
                { title: "Nouveau cours", description: "Description" },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });

        it("transmet au service les données nettoyées et transformées par Zod (trim, catégorie, suppression des champs non autorisés)", async () => {
            const created = {
                id: 2,
                teacherId: 10,
                title: "Cours nettoyé",
                description: "Description nettoyée",
                category: "Dev",
                status: "DRAFT"
            };
            mocks.createCourse.mockResolvedValue(created);

            const res = await fetch(`${baseUrl}/api/courses`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({
                    title: "  Cours nettoyé  ",
                    description: "  Description nettoyée  ",
                    category: "1",
                    teacherId: 999,
                    status: "PUBLISHED"
                })
            });

            expect(res.status).toBe(201);
            expect(mocks.createCourse).toHaveBeenCalledWith(
                {
                    title: "Cours nettoyé",
                    description: "Description nettoyée",
                    category: "Dev"
                },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });

        it("rejette 400 si le titre est vide après trim", async () => {
            const res = await fetch(`${baseUrl}/api/courses`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ title: "   " })
            });

            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(mocks.createCourse).not.toHaveBeenCalled();
        });

        it("rejette 400 si la catégorie est invalide", async () => {
            const res = await fetch(`${baseUrl}/api/courses`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({
                    title: "Cours valide",
                    category: "CATEGORIE_INCONNUE"
                })
            });

            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(mocks.createCourse).not.toHaveBeenCalled();
        });
    });

    describe("3. GET /api/courses/:id", () => {
        it("rejette 400 si l'identifiant n'est pas un entier strictement positif", async () => {
            const res = await fetch(`${baseUrl}/api/courses/non-numeric`);
            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(mocks.getCourseById).not.toHaveBeenCalled();
        });

        it("rejette 400 si l'identifiant est zéro ou négatif", async () => {
            const res = await fetch(`${baseUrl}/api/courses/0`);
            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(mocks.getCourseById).not.toHaveBeenCalled();
        });

        it("retourne 200 avec le cours si l'identifiant est valide", async () => {
            const course = { id: 42, title: "Cours 42", status: "PUBLISHED" };
            mocks.getCourseById.mockResolvedValue(course);

            const res = await fetch(`${baseUrl}/api/courses/42`);
            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body).toEqual(course);
            expect(mocks.getCourseById).toHaveBeenCalledWith(42, undefined);
        });

        it("retourne 200 avec le cours si l'identifiant est un UUID valide", async () => {
            const uuid = "550e8400-e29b-41d4-a716-446655440000";
            const course = { id: 42, uuid, title: "Cours UUID", status: "PUBLISHED" };
            mocks.getCourseById.mockResolvedValue(course);

            const res = await fetch(`${baseUrl}/api/courses/${uuid}`);
            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body).toEqual(course);
            expect(mocks.getCourseById).toHaveBeenCalledWith(uuid, undefined);
        });
    });

    describe("4. PATCH /api/courses/:id", () => {
        it("rejette 401 sans token", async () => {
            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: "Nouveau titre" })
            });
            expect(res.status).toBe(401);
        });

        it("rejette 403 pour un LEARNER", async () => {
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("LEARNER")
            });

            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer learner-token"
                },
                body: JSON.stringify({ title: "Nouveau titre" })
            });
            expect(res.status).toBe(403);
        });

        it("rejette 400 si aucun champ à modifier n'est fourni", async () => {
            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({})
            });
            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
        });

        it("rejette 400 si le champ status est envoyé", async () => {
            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ title: "Valid", status: "PUBLISHED" })
            });
            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
        });

        it("met à jour le cours et retourne 200", async () => {
            const updated = { id: 42, title: "Titre modifié" };
            mocks.updateCourse.mockResolvedValue(updated);

            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ title: "Titre modifié" })
            });

            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body).toEqual(updated);
            expect(mocks.updateCourse).toHaveBeenCalledWith(
                42,
                { title: "Titre modifié" },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });

        it("met à jour uniquement la catégorie et retourne 200", async () => {
            const updated = { id: 42, title: "Cours 42", category: "Data" };
            mocks.updateCourse.mockResolvedValue(updated);

            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ category: "Data" })
            });

            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body).toEqual(updated);
            expect(mocks.updateCourse).toHaveBeenCalledWith(
                42,
                { category: "Data" },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });

        it("met à jour titre, description et catégorie simultanément et retourne 200", async () => {
            const updated = {
                id: 42,
                title: "Titre complet",
                description: "Nouvelle description",
                category: "Dev"
            };
            mocks.updateCourse.mockResolvedValue(updated);

            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({
                    title: "  Titre complet  ",
                    description: "  Nouvelle description  ",
                    category: "1"
                })
            });

            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body).toEqual(updated);
            expect(mocks.updateCourse).toHaveBeenCalledWith(
                42,
                {
                    title: "Titre complet",
                    description: "Nouvelle description",
                    category: "Dev"
                },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });

        it("rejette 400 si la catégorie envoyée est invalide", async () => {
            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ category: "INVALIDE" })
            });

            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(mocks.updateCourse).not.toHaveBeenCalled();
        });

        it("rejette 403 si un LEARNER tente de modifier la catégorie", async () => {
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("LEARNER")
            });

            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer learner-token"
                },
                body: JSON.stringify({ category: "Data" })
            });

            expect(res.status).toBe(403);
            expect(mocks.updateCourse).not.toHaveBeenCalled();
        });
    });

    describe("5. DELETE /api/courses/:id", () => {
        it("rejette 401 sans token", async () => {
            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "DELETE"
            });
            expect(res.status).toBe(401);
        });

        it("rejette 403 pour un LEARNER", async () => {
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("LEARNER")
            });

            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "DELETE",
                headers: { Authorization: "Bearer learner-token" }
            });
            expect(res.status).toBe(403);
        });

        it("supprime le cours et retourne 204 sans contenu", async () => {
            mocks.deleteCourse.mockResolvedValue(undefined);

            const res = await fetch(`${baseUrl}/api/courses/42`, {
                method: "DELETE",
                headers: { Authorization: "Bearer teacher-token" }
            });

            expect(res.status).toBe(204);
            expect(mocks.deleteCourse).toHaveBeenCalledWith(42, {
                userId: 10,
                sessionId: "sess-teacher",
                role: "TEACHER",
                emailVerified: true
            });
        });
    });

    describe("6. POST /api/courses/:id/publish", () => {
        it("rejette 401 sans token", async () => {
            const res = await fetch(`${baseUrl}/api/courses/42/publish`, {
                method: "POST"
            });
            expect(res.status).toBe(401);
        });

        it("rejette 403 pour un LEARNER", async () => {
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("LEARNER")
            });

            const res = await fetch(`${baseUrl}/api/courses/42/publish`, {
                method: "POST",
                headers: { Authorization: "Bearer learner-token" }
            });
            expect(res.status).toBe(403);
        });

        it("publie le cours et retourne 200", async () => {
            const published = { id: 42, status: "PUBLISHED" };
            mocks.publishCourse.mockResolvedValue(published);

            const res = await fetch(`${baseUrl}/api/courses/42/publish`, {
                method: "POST",
                headers: { Authorization: "Bearer teacher-token" }
            });

            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body).toEqual(published);
            expect(mocks.publishCourse).toHaveBeenCalledWith(42, {
                userId: 10,
                sessionId: "sess-teacher",
                role: "TEACHER",
                emailVerified: true
            });
        });
    });

    describe("7. POST /api/courses/:id/modules", () => {
        it("rejette 401 sans token", async () => {
            const res = await fetch(`${baseUrl}/api/courses/42/modules`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: "Module 1" })
            });
            expect(res.status).toBe(401);
        });

        it("rejette 400 si le body est invalide (sans titre)", async () => {
            const res = await fetch(`${baseUrl}/api/courses/42/modules`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ description: "Sans titre" })
            });
            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
        });

        it("ajoute un module et retourne 201", async () => {
            const createdModule = { id: 10, courseId: 42, title: "Module 1" };
            mocks.addModule.mockResolvedValue(createdModule);

            const res = await fetch(`${baseUrl}/api/courses/42/modules`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ title: "Module 1" })
            });

            expect(res.status).toBe(201);
            const body = await res.json();
            expect(body).toEqual(createdModule);
            expect(mocks.addModule).toHaveBeenCalledWith(
                42,
                { title: "Module 1" },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });
    });

    describe("8. POST /api/courses/modules/:moduleId/lessons", () => {
        it("rejette 401 sans token", async () => {
            const res = await fetch(
                `${baseUrl}/api/courses/modules/10/lessons`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        title: "Leçon 1",
                        content: "Contenu"
                    })
                }
            );
            expect(res.status).toBe(401);
        });

        it("rejette 400 si moduleId n'est pas un nombre positif", async () => {
            const res = await fetch(
                `${baseUrl}/api/courses/modules/-5/lessons`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: "Bearer teacher-token"
                    },
                    body: JSON.stringify({
                        title: "Leçon 1",
                        content: "Contenu"
                    })
                }
            );
            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
        });

        it("rejette 400 si content est manquant", async () => {
            const res = await fetch(
                `${baseUrl}/api/courses/modules/10/lessons`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: "Bearer teacher-token"
                    },
                    body: JSON.stringify({ title: "Leçon 1" })
                }
            );
            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
        });

        it("ajoute une leçon et retourne 201", async () => {
            const createdLesson = {
                id: 100,
                moduleId: 10,
                title: "Leçon 1",
                content: "Contenu"
            };
            mocks.addLesson.mockResolvedValue(createdLesson);

            const res = await fetch(
                `${baseUrl}/api/courses/modules/10/lessons`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: "Bearer teacher-token"
                    },
                    body: JSON.stringify({
                        title: "Leçon 1",
                        content: "Contenu"
                    })
                }
            );

            expect(res.status).toBe(201);
            const body = await res.json();
            expect(body).toEqual(createdLesson);
            expect(mocks.addLesson).toHaveBeenCalledWith(
                10,
                { title: "Leçon 1", content: "Contenu" },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });

        it("ajoute une leçon avec un moduleId sous forme d'UUID et retourne 201", async () => {
            const moduleUuid = "550e8400-e29b-41d4-a716-446655440000";
            const createdLesson = {
                id: 101,
                moduleId: 10,
                title: "Leçon UUID",
                content: "Contenu UUID"
            };
            mocks.addLesson.mockResolvedValue(createdLesson);

            const res = await fetch(
                `${baseUrl}/api/courses/modules/${moduleUuid}/lessons`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: "Bearer teacher-token"
                    },
                    body: JSON.stringify({
                        title: "Leçon UUID",
                        content: "Contenu UUID"
                    })
                }
            );

            expect(res.status).toBe(201);
            const body = await res.json();
            expect(body).toEqual(createdLesson);
            expect(mocks.addLesson).toHaveBeenCalledWith(
                moduleUuid,
                { title: "Leçon UUID", content: "Contenu UUID" },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });
    });

    describe("9. PATCH /api/courses/modules/:moduleId", () => {
        it("rejette 401 sans token", async () => {
            const res = await fetch(`${baseUrl}/api/courses/modules/10`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: "Nouveau titre" })
            });
            expect(res.status).toBe(401);
        });

        it("rejette 403 pour un LEARNER", async () => {
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("LEARNER")
            });

            const res = await fetch(`${baseUrl}/api/courses/modules/10`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer learner-token"
                },
                body: JSON.stringify({ title: "Nouveau titre" })
            });
            expect(res.status).toBe(403);
            expect(mocks.updateModule).not.toHaveBeenCalled();
        });

        it("rejette 400 si le body est vide ou invalide", async () => {
            const res = await fetch(`${baseUrl}/api/courses/modules/10`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({})
            });
            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(mocks.updateModule).not.toHaveBeenCalled();
        });

        it("met à jour le module (200) et ignore les champs protégés (courseId, position, status)", async () => {
            const updated = { id: 10, title: "Module nettoyé", description: "Desc nettoyée" };
            mocks.updateModule.mockResolvedValue(updated);

            const res = await fetch(`${baseUrl}/api/courses/modules/10`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({
                    title: "  Module nettoyé  ",
                    description: "  Desc nettoyée  ",
                    courseId: 999,
                    position: 42,
                    status: "DRAFT"
                })
            });

            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body).toEqual(updated);
            expect(mocks.updateModule).toHaveBeenCalledWith(
                10,
                { title: "Module nettoyé", description: "Desc nettoyée" },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });
    });

    describe("10. PATCH /api/courses/lessons/:lessonId", () => {
        it("rejette 401 sans token", async () => {
            const res = await fetch(`${baseUrl}/api/courses/lessons/20`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: "Nouveau titre" })
            });
            expect(res.status).toBe(401);
        });

        it("rejette 403 pour un LEARNER", async () => {
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("LEARNER")
            });

            const res = await fetch(`${baseUrl}/api/courses/lessons/20`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer learner-token"
                },
                body: JSON.stringify({ title: "Nouveau titre" })
            });
            expect(res.status).toBe(403);
            expect(mocks.updateLesson).not.toHaveBeenCalled();
        });

        it("rejette 400 si le body est vide ou si content est vide après trim", async () => {
            const res = await fetch(`${baseUrl}/api/courses/lessons/20`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ content: "   " })
            });
            expect(res.status).toBe(400);
            const body = await res.json();
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(mocks.updateLesson).not.toHaveBeenCalled();
        });

        it("met à jour la leçon (200) et ignore les champs protégés (moduleId, position, enrollmentId, isCompleted)", async () => {
            const updated = { id: 20, title: "Leçon nettoyée", content: "Contenu nettoyé" };
            mocks.updateLesson.mockResolvedValue(updated);

            const res = await fetch(`${baseUrl}/api/courses/lessons/20`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({
                    title: "  Leçon nettoyée  ",
                    content: "  Contenu nettoyé  ",
                    moduleId: 999,
                    position: 99,
                    enrollmentId: 5,
                    isCompleted: false
                })
            });

            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body).toEqual(updated);
            expect(mocks.updateLesson).toHaveBeenCalledWith(
                20,
                { title: "Leçon nettoyée", content: "Contenu nettoyé" },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });
    });

    describe("11. PATCH /api/courses/:id/modules/reorder", () => {
        it("rejette 401 sans token", async () => {
            const res = await fetch(`${baseUrl}/api/courses/42/modules/reorder`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ moduleIds: [1, 2] })
            });
            expect(res.status).toBe(401);
        });

        it("rejette 403 pour un LEARNER", async () => {
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("LEARNER")
            });

            const res = await fetch(`${baseUrl}/api/courses/42/modules/reorder`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer learner-token"
                },
                body: JSON.stringify({ moduleIds: [1, 2] })
            });
            expect(res.status).toBe(403);
            expect(mocks.reorderModules).not.toHaveBeenCalled();
        });

        it("rejette 400 si moduleIds est vide ou mal formé", async () => {
            const resEmpty = await fetch(`${baseUrl}/api/courses/42/modules/reorder`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ moduleIds: [] })
            });
            expect(resEmpty.status).toBe(400);

            const resBad = await fetch(`${baseUrl}/api/courses/42/modules/reorder`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ moduleIds: ["not-an-id"] })
            });
            expect(resBad.status).toBe(400);
            expect(mocks.reorderModules).not.toHaveBeenCalled();
        });

        it("réordonne les modules et retourne 200 avec IDs mixtes", async () => {
            const modUuid = "550e8400-e29b-41d4-a716-446655440000";
            const reordered = [{ id: 2, position: 1 }, { id: 1, position: 2 }];
            mocks.reorderModules.mockResolvedValue(reordered);

            const res = await fetch(`${baseUrl}/api/courses/42/modules/reorder`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ moduleIds: [modUuid, "1"] })
            });

            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body).toEqual(reordered);
            expect(mocks.reorderModules).toHaveBeenCalledWith(
                42,
                { moduleIds: [modUuid, 1] },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });
    });

    describe("12. PATCH /api/courses/modules/:moduleId/lessons/reorder", () => {
        it("rejette 401 sans token", async () => {
            const res = await fetch(`${baseUrl}/api/courses/modules/10/lessons/reorder`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ lessonIds: [1, 2] })
            });
            expect(res.status).toBe(401);
        });

        it("rejette 403 pour un LEARNER", async () => {
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("LEARNER")
            });

            const res = await fetch(`${baseUrl}/api/courses/modules/10/lessons/reorder`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer learner-token"
                },
                body: JSON.stringify({ lessonIds: [1, 2] })
            });
            expect(res.status).toBe(403);
            expect(mocks.reorderLessons).not.toHaveBeenCalled();
        });

        it("rejette 400 si lessonIds est vide ou mal formé", async () => {
            const resEmpty = await fetch(`${baseUrl}/api/courses/modules/10/lessons/reorder`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ lessonIds: [] })
            });
            expect(resEmpty.status).toBe(400);

            const resBad = await fetch(`${baseUrl}/api/courses/modules/10/lessons/reorder`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ lessonIds: [0] })
            });
            expect(resBad.status).toBe(400);
            expect(mocks.reorderLessons).not.toHaveBeenCalled();
        });

        it("réordonne les leçons et retourne 200 avec IDs mixtes", async () => {
            const lesUuid = "660e8400-e29b-41d4-a716-446655440000";
            const reordered = [{ id: 20, position: 1 }, { id: 10, position: 2 }];
            mocks.reorderLessons.mockResolvedValue(reordered);

            const res = await fetch(`${baseUrl}/api/courses/modules/10/lessons/reorder`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer teacher-token"
                },
                body: JSON.stringify({ lessonIds: [lesUuid, "10"] })
            });

            expect(res.status).toBe(200);
            const body = await res.json();
            expect(body).toEqual(reordered);
            expect(mocks.reorderLessons).toHaveBeenCalledWith(
                10,
                { lessonIds: [lesUuid, 10] },
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });
    });

    describe("13. DELETE /api/courses/lessons/:lessonId", () => {
        it("rejette 401 sans token", async () => {
            const res = await fetch(`${baseUrl}/api/courses/lessons/20`, {
                method: "DELETE"
            });
            expect(res.status).toBe(401);
            expect(mocks.deleteLesson).not.toHaveBeenCalled();
        });

        it("rejette 403 pour un LEARNER", async () => {
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("LEARNER")
            });

            const res = await fetch(`${baseUrl}/api/courses/lessons/20`, {
                method: "DELETE",
                headers: {
                    Authorization: "Bearer learner-token"
                }
            });
            expect(res.status).toBe(403);
            expect(mocks.deleteLesson).not.toHaveBeenCalled();
        });

        it("rejette 400 si lessonId est invalide", async () => {
            const res = await fetch(`${baseUrl}/api/courses/lessons/invalid-id`, {
                method: "DELETE",
                headers: {
                    Authorization: "Bearer teacher-token"
                }
            });
            expect(res.status).toBe(400);
            expect(mocks.deleteLesson).not.toHaveBeenCalled();
        });

        it("supprime la leçon avec ID numérique et retourne 204", async () => {
            mocks.deleteLesson.mockResolvedValue(undefined);

            const res = await fetch(`${baseUrl}/api/courses/lessons/20`, {
                method: "DELETE",
                headers: {
                    Authorization: "Bearer teacher-token"
                }
            });

            expect(res.status).toBe(204);
            expect(mocks.deleteLesson).toHaveBeenCalledWith(
                20,
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });

        it("supprime la leçon avec UUID et retourne 204", async () => {
            const lesUuid = "660e8400-e29b-41d4-a716-446655440000";
            mocks.deleteLesson.mockResolvedValue(undefined);

            const res = await fetch(`${baseUrl}/api/courses/lessons/${lesUuid}`, {
                method: "DELETE",
                headers: {
                    Authorization: "Bearer teacher-token"
                }
            });

            expect(res.status).toBe(204);
            expect(mocks.deleteLesson).toHaveBeenCalledWith(
                lesUuid,
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });
    });

    describe("DELETE /api/courses/modules/:moduleId", () => {
        it("rejette 401 si non authentifié", async () => {
            const res = await fetch(`${baseUrl}/api/courses/modules/101`, {
                method: "DELETE"
            });
            expect(res.status).toBe(401);
            expect(mocks.deleteModule).not.toHaveBeenCalled();
        });

        it("rejette 403 si LEARNER", async () => {
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("LEARNER")
            });

            const res = await fetch(`${baseUrl}/api/courses/modules/101`, {
                method: "DELETE",
                headers: {
                    Authorization: "Bearer learner-token"
                }
            });
            expect(res.status).toBe(403);
            expect(mocks.deleteModule).not.toHaveBeenCalled();
        });

        it("rejette 400 si moduleId est invalide", async () => {
            const res = await fetch(`${baseUrl}/api/courses/modules/invalid-id`, {
                method: "DELETE",
                headers: {
                    Authorization: "Bearer teacher-token"
                }
            });
            expect(res.status).toBe(400);
            expect(mocks.deleteModule).not.toHaveBeenCalled();
        });

        it("supprime le module avec ID numérique et retourne 204", async () => {
            mocks.deleteModule.mockResolvedValue(undefined);

            const res = await fetch(`${baseUrl}/api/courses/modules/101`, {
                method: "DELETE",
                headers: {
                    Authorization: "Bearer teacher-token"
                }
            });

            expect(res.status).toBe(204);
            expect(mocks.deleteModule).toHaveBeenCalledWith(
                101,
                { userId: 10, sessionId: "sess-teacher", role: "TEACHER", emailVerified: true }
            );
        });

        it("supprime le module avec UUID et retourne 204", async () => {
            const modUuid = "770e8400-e29b-41d4-a716-446655440000";
            mocks.verifyToken.mockReturnValue({
                userId: 1,
                sessionId: "sess-admin"
            });
            mocks.findById.mockResolvedValue({
                get: vi.fn().mockReturnValue("ADMIN")
            });
            mocks.deleteModule.mockResolvedValue(undefined);

            const res = await fetch(`${baseUrl}/api/courses/modules/${modUuid}`, {
                method: "DELETE",
                headers: {
                    Authorization: "Bearer admin-token"
                }
            });

            expect(res.status).toBe(204);
            expect(mocks.deleteModule).toHaveBeenCalledWith(
                modUuid,
                { userId: 1, sessionId: "sess-admin", role: "ADMIN", emailVerified: true }
            );
        });
    });
});
