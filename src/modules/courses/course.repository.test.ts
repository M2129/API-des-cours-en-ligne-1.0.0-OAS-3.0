import { beforeEach, describe, expect, it, vi } from "vitest";

const { Course, Enrollment, Lesson, LessonProgress, Module, User } = vi.hoisted(() => ({
    Course: {
        create: vi.fn(),
        findByPk: vi.fn(),
        findOne: vi.fn(),
        findAll: vi.fn(),
        findAndCountAll: vi.fn()
    },
    Enrollment: {
        count: vi.fn()
    },
    Lesson: {
        findByPk: vi.fn(),
        max: vi.fn(),
        create: vi.fn()
    },
    LessonProgress: {
        count: vi.fn()
    },
    Module: {
        findByPk: vi.fn(),
        findOne: vi.fn(),
        max: vi.fn(),
        create: vi.fn()
    },
    User: {}
}));

vi.mock("../../database/models.js", () => ({
    Course,
    Enrollment,
    Lesson,
    LessonProgress,
    Module,
    User
}));

import { CourseRepository } from "./course.repository.js";

describe("CourseRepository", () => {
    let repository: CourseRepository;

    beforeEach(() => {
        vi.clearAllMocks();
        repository = new CourseRepository();
    });


    describe("getNextModulePosition", () => {
        it("devrait retourner la position maximale + 1", async () => {
            Module.max.mockResolvedValue(3);

            const result = await repository.getNextModulePosition(1);

            expect(result).toBe(4);

            expect(Module.max).toHaveBeenCalledWith("position", {
                where: { courseId: 1 }
            });
        });

        it("devrait retourner 1 lorsqu'aucun module n'existe", async () => {
            Module.max.mockResolvedValue(null);

            const result = await repository.getNextModulePosition(1);

            expect(result).toBe(1);
        });

        it("devrait retourner 1 lorsque max retourne NaN", async () => {
            Module.max.mockResolvedValue(Number.NaN);

            const result = await repository.getNextModulePosition(1);

            expect(result).toBe(1);
        });
    });


    describe("createModule", () => {
        it("devrait créer un module avec la position automatique", async () => {
            Module.max.mockResolvedValue(2);
            Module.create.mockResolvedValue({ id: 1 });

            await repository.createModule({
                courseId: 10,
                title: "Introduction",
                description: "Présentation du cours"
            });

            expect(Module.create).toHaveBeenCalledWith({
                courseId: 10,
                title: "Introduction",
                description: "Présentation du cours",
                position: 3
            });
        });

        it("devrait utiliser la position fournie explicitement", async () => {
            Module.create.mockResolvedValue({ id: 2 });

            await repository.createModule({
                courseId: 10,
                title: "Chapitre 2",
                description: "Deuxième chapitre",
                position: 5
            });

            expect(Module.create).toHaveBeenCalledWith({
                courseId: 10,
                title: "Chapitre 2",
                description: "Deuxième chapitre",
                position: 5
            });

            expect(Module.max).not.toHaveBeenCalled();
        });

        it("devrait utiliser null si aucune description n'est fournie", async () => {
            Module.max.mockResolvedValue(null);
            Module.create.mockResolvedValue({ id: 3 });

            await repository.createModule({
                courseId: 10,
                title: "Introduction"
            });

            expect(Module.create).toHaveBeenCalledWith({
                courseId: 10,
                title: "Introduction",
                description: null,
                position: 1
            });
        });
    });


    describe("getNextLessonPosition", () => {
        it("devrait retourner la position maximale + 1", async () => {
            Lesson.max.mockResolvedValue(4);

            const result = await repository.getNextLessonPosition(7);

            expect(result).toBe(5);

            expect(Lesson.max).toHaveBeenCalledWith("position", {
                where: { moduleId: 7 }
            });
        });

        it("devrait retourner 1 lorsqu'aucune leçon n'existe", async () => {
            Lesson.max.mockResolvedValue(null);

            const result = await repository.getNextLessonPosition(7);

            expect(result).toBe(1);
        });

        it("devrait retourner 1 lorsque max retourne NaN", async () => {
            Lesson.max.mockResolvedValue(Number.NaN);

            const result = await repository.getNextLessonPosition(7);

            expect(result).toBe(1);
        });
    });


    describe("createLesson", () => {
        it("devrait créer une leçon avec la position automatique", async () => {
            Lesson.max.mockResolvedValue(2);
            Lesson.create.mockResolvedValue({ id: 1 });

            await repository.createLesson({
                moduleId: 7,
                title: "Les variables",
                content: "Introduction aux variables"
            });

            expect(Lesson.create).toHaveBeenCalledWith({
                moduleId: 7,
                title: "Les variables",
                content: "Introduction aux variables",
                position: 3
            });
        });

        it("devrait utiliser la position fournie explicitement", async () => {
            Lesson.create.mockResolvedValue({ id: 2 });

            await repository.createLesson({
                moduleId: 7,
                title: "Les conditions",
                content: "Introduction aux conditions",
                position: 8
            });

            expect(Lesson.create).toHaveBeenCalledWith({
                moduleId: 7,
                title: "Les conditions",
                content: "Introduction aux conditions",
                position: 8
            });

            expect(Lesson.max).not.toHaveBeenCalled();
        });

        it("devrait utiliser la position 1 si aucune leçon n'existe", async () => {
            Lesson.max.mockResolvedValue(null);
            Lesson.create.mockResolvedValue({ id: 3 });

            await repository.createLesson({
                moduleId: 7,
                title: "Première leçon",
                content: "Contenu de la première leçon"
            });

            expect(Lesson.create).toHaveBeenCalledWith({
                moduleId: 7,
                title: "Première leçon",
                content: "Contenu de la première leçon",
                position: 1
            });
        });
    });

    describe("findModuleById (support UUID et ID numérique)", () => {
        it("devrait appeler findByPk pour un identifiant numérique", async () => {
            Module.findByPk.mockResolvedValue({ id: 5 });

            const result = await repository.findModuleById(5);

            expect(Module.findByPk).toHaveBeenCalledWith(5, expect.any(Object));
            expect(result).toEqual({ id: 5 });
        });

        it("devrait appeler findOne where uuid pour un identifiant UUID", async () => {
            const uuid = "550e8400-e29b-41d4-a716-446655440000";
            Module.findOne = vi.fn().mockResolvedValue({ id: 5, uuid });

            const result = await repository.findModuleById(uuid);

            expect(Module.findOne).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { uuid }
                })
            );
            expect(result).toEqual({ id: 5, uuid });
        });
    });

    describe("findCourseForLock et findModuleForLock", () => {
        const mockTransaction = { LOCK: { UPDATE: "UPDATE" } } as any;

        it("findCourseForLock utilise la transaction, LOCK.UPDATE et aucun include (ID numérique)", async () => {
            Course.findByPk.mockResolvedValue({ id: 10 });

            await repository.findCourseForLock(10, { transaction: mockTransaction });

            expect(Course.findByPk).toHaveBeenCalledWith(10, {
                attributes: ["id", "uuid", "teacherId", "status"],
                transaction: mockTransaction,
                lock: "UPDATE"
            });
            const callOpts = Course.findByPk.mock.calls[0]?.[1];
            expect(callOpts).not.toHaveProperty("include");
        });

        it("findCourseForLock utilise la transaction, LOCK.UPDATE et aucun include (UUID)", async () => {
            const uuid = "550e8400-e29b-41d4-a716-446655440000";
            Course.findOne.mockResolvedValue({ id: 10, uuid });

            await repository.findCourseForLock(uuid, { transaction: mockTransaction });

            expect(Course.findOne).toHaveBeenCalledWith({
                where: { uuid },
                attributes: ["id", "uuid", "teacherId", "status"],
                transaction: mockTransaction,
                lock: "UPDATE"
            });
            const callOpts = Course.findOne.mock.calls[0]?.[0];
            expect(callOpts).not.toHaveProperty("include");
        });

        it("findModuleForLock utilise la transaction, LOCK.UPDATE et aucun include (ID numérique)", async () => {
            Module.findByPk.mockResolvedValue({ id: 5 });

            await repository.findModuleForLock(5, { transaction: mockTransaction });

            expect(Module.findByPk).toHaveBeenCalledWith(5, {
                attributes: ["id", "uuid", "courseId"],
                transaction: mockTransaction,
                lock: "UPDATE"
            });
            const callOpts = Module.findByPk.mock.calls[0]?.[1];
            expect(callOpts).not.toHaveProperty("include");
        });

        it("findModuleForLock utilise la transaction, LOCK.UPDATE et aucun include (UUID)", async () => {
            const uuid = "660e8400-e29b-41d4-a716-446655440000";
            Module.findOne.mockResolvedValue({ id: 5, uuid });

            await repository.findModuleForLock(uuid, { transaction: mockTransaction });

            expect(Module.findOne).toHaveBeenCalledWith({
                where: { uuid },
                attributes: ["id", "uuid", "courseId"],
                transaction: mockTransaction,
                lock: "UPDATE"
            });
            const callOpts = Module.findOne.mock.calls[0]?.[0];
            expect(callOpts).not.toHaveProperty("include");
        });
    });

    describe("countLessonProgress, countEnrollments et deleteLesson", () => {
        const mockTransaction = { LOCK: { UPDATE: "UPDATE" } } as any;

        it("countLessonProgress compte les entrées de progression avec la transaction", async () => {
            LessonProgress.count.mockResolvedValue(2);

            const count = await repository.countLessonProgress(15, {
                transaction: mockTransaction
            });

            expect(count).toBe(2);
            expect(LessonProgress.count).toHaveBeenCalledWith({
                where: { lessonId: 15 },
                transaction: mockTransaction
            });
        });

        it("countEnrollments transmet la transaction", async () => {
            Enrollment.count.mockResolvedValue(3);

            const count = await repository.countEnrollments(42, {
                transaction: mockTransaction
            });

            expect(count).toBe(3);
            expect(Enrollment.count).toHaveBeenCalledWith({
                where: { courseId: 42 },
                transaction: mockTransaction
            });
        });

        it("deleteLesson appelle destroy avec la transaction", async () => {
            const lessonInstance = { destroy: vi.fn().mockResolvedValue(undefined) } as any;

            await repository.deleteLesson(lessonInstance, {
                transaction: mockTransaction
            });

            expect(lessonInstance.destroy).toHaveBeenCalledWith({
                transaction: mockTransaction
            });
        });

        it("countLessonProgressByLessonIds retourne 0 sans requête SQL si le tableau est vide", async () => {
            const count = await repository.countLessonProgressByLessonIds([], {
                transaction: mockTransaction
            });

            expect(count).toBe(0);
            expect(LessonProgress.count).not.toHaveBeenCalled();
        });

        it("countLessonProgressByLessonIds compte avec Op.in et la transaction", async () => {
            LessonProgress.count.mockResolvedValue(4);

            const count = await repository.countLessonProgressByLessonIds(
                [10, 20],
                { transaction: mockTransaction }
            );

            expect(count).toBe(4);
            expect(LessonProgress.count).toHaveBeenCalledTimes(1);
            const arg = LessonProgress.count.mock.calls[0]?.[0];
            expect(arg.transaction).toBe(mockTransaction);
            expect(arg.where.lessonId).toBeDefined();
        });

        it("deleteModule appelle destroy avec et sans transaction", async () => {
            const moduleInstance = { destroy: vi.fn().mockResolvedValue(undefined) } as any;

            await repository.deleteModule(moduleInstance, {
                transaction: mockTransaction
            });
            expect(moduleInstance.destroy).toHaveBeenCalledWith({
                transaction: mockTransaction
            });

            await repository.deleteModule(moduleInstance);
            expect(moduleInstance.destroy).toHaveBeenLastCalledWith();
        });
    });

    describe("findAll et findAllPaginated (tri et pagination)", () => {
        it("findAll applique un tri déterministe selon sort (recent, oldest, title)", async () => {
            Course.findAll.mockResolvedValue([]);

            await repository.findAll(undefined, "recent");
            expect(Course.findAll).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    order: [["createdAt", "DESC"], ["id", "DESC"]]
                })
            );

            await repository.findAll(undefined, "oldest");
            expect(Course.findAll).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    order: [["createdAt", "ASC"], ["id", "ASC"]]
                })
            );

            await repository.findAll(undefined, "title");
            expect(Course.findAll).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    order: [["title", "ASC"], ["id", "ASC"]]
                })
            );
        });

        it("findAllPaginated calcule offset, totalPages et applique le tri demandé", async () => {
            Course.findAndCountAll.mockResolvedValue({
                rows: [{ id: 1 }],
                count: 23
            });

            const result = await repository.findAllPaginated(
                { status: "PUBLISHED" },
                { page: 2, limit: 10 },
                "title"
            );

            expect(Course.findAndCountAll).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { status: "PUBLISHED" },
                    order: [["title", "ASC"], ["id", "ASC"]],
                    limit: 10,
                    offset: 10
                })
            );
            expect(result).toEqual({
                rows: [{ id: 1 }],
                count: 23,
                page: 2,
                limit: 10,
                totalPages: 3
            });
        });
    });
});
