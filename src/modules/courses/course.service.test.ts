import { beforeEach, describe, expect, it, vi } from "vitest";
import { Op } from "sequelize";
import {
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError
} from "../../shared/errors.js";
const { mockTransaction, sequelizeTransaction } = vi.hoisted(() => {
    const tx = { LOCK: { UPDATE: "UPDATE" } };
    return {
        mockTransaction: tx,
        sequelizeTransaction: vi.fn(async (callback: (t: typeof tx) => unknown) =>
            callback(tx)
        )
    };
});

vi.mock("../../database/sequelize.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../../database/sequelize.js")>();
    return {
        ...actual,
        sequelize: Object.assign(actual.sequelize, {
            transaction: sequelizeTransaction
        })
    };
});

import { CourseService, type UserContext } from "./course.service.js";
import type { CourseRepository } from "./course.repository.js";

describe("CourseService", () => {
    let mockCourseRepository: {
        create: ReturnType<typeof vi.fn>;
        findById: ReturnType<typeof vi.fn>;
        findCourseForLock: ReturnType<typeof vi.fn>;
        findByUuid: ReturnType<typeof vi.fn>;
        findAll: ReturnType<typeof vi.fn>;
        findAllPaginated: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
        delete: ReturnType<typeof vi.fn>;
        countEnrollments: ReturnType<typeof vi.fn>;
        countLessonProgress: ReturnType<typeof vi.fn>;
        countLessonProgressByLessonIds: ReturnType<typeof vi.fn>;
        findModuleById: ReturnType<typeof vi.fn>;
        findModuleForLock: ReturnType<typeof vi.fn>;
        findModulesByCourseId: ReturnType<typeof vi.fn>;
        createModule: ReturnType<typeof vi.fn>;
        updateModule: ReturnType<typeof vi.fn>;
        updateModulePosition: ReturnType<typeof vi.fn>;
        deleteModule: ReturnType<typeof vi.fn>;
        findLessonById: ReturnType<typeof vi.fn>;
        findLessonsByModuleId: ReturnType<typeof vi.fn>;
        createLesson: ReturnType<typeof vi.fn>;
        updateLesson: ReturnType<typeof vi.fn>;
        updateLessonPosition: ReturnType<typeof vi.fn>;
        deleteLesson: ReturnType<typeof vi.fn>;
    };
    let courseService: CourseService;

    const teacherUser: UserContext = { userId: 10, role: "TEACHER" };
    const otherTeacherUser: UserContext = { userId: 99, role: "TEACHER" };
    const adminUser: UserContext = { userId: 1, role: "ADMIN" };
    const learnerUser: UserContext = { userId: 20, role: "LEARNER" };

    function createMockCourse(overrides: Record<string, unknown> = {}) {
        const attributes: Record<string, unknown> = {
            id: 1,
            teacherId: 10,
            title: "Titre Cours",
            description: "Description",
            status: "DRAFT",
            createdAt: new Date(),
            updatedAt: new Date(),
            ...overrides
        };

        return {
            get: vi.fn((key: string) => attributes[key]),
            update: vi.fn(async (data: Record<string, unknown>) => {
                Object.assign(attributes, data);
                return attributes;
            }),
            destroy: vi.fn()
        };
    }

    function createMockModule(overrides: Record<string, unknown> = {}) {
        const attributes: Record<string, unknown> = {
            id: 101,
            courseId: 1,
            title: "Module 1",
            description: "Desc Module",
            position: 1,
            ...overrides
        };

        return {
            get: vi.fn((key: string) => attributes[key])
        };
    }

    beforeEach(() => {
        vi.clearAllMocks();

        mockCourseRepository = {
            create: vi.fn(),
            findById: vi.fn(),
            findCourseForLock: vi.fn(),
            findByUuid: vi.fn(),
            findAll: vi.fn(),
            findAllPaginated: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
            countEnrollments: vi.fn(),
            countLessonProgress: vi.fn(),
            countLessonProgressByLessonIds: vi.fn(),
            findModuleById: vi.fn(),
            findModuleForLock: vi.fn(),
            findModulesByCourseId: vi.fn().mockResolvedValue([]),
            createModule: vi.fn(),
            updateModule: vi.fn(),
            updateModulePosition: vi.fn(),
            deleteModule: vi.fn(),
            findLessonById: vi.fn(),
            findLessonsByModuleId: vi.fn().mockResolvedValue([]),
            createLesson: vi.fn(),
            updateLesson: vi.fn(),
            updateLessonPosition: vi.fn(),
            deleteLesson: vi.fn()
        };

        courseService = new CourseService(
            mockCourseRepository as unknown as CourseRepository
        );
    });

    describe("createCourse", () => {
        it("crée un cours en statut DRAFT pour l'enseignant connecté", async () => {
            const input = {
                title: "Apprendre TypeScript",
                description: "De zéro à héros"
            };

            const createdCourse = createMockCourse({
                teacherId: teacherUser.userId,
                title: input.title,
                description: input.description,
                status: "DRAFT"
            });

            mockCourseRepository.create.mockResolvedValue(createdCourse);

            const result = await courseService.createCourse(input, teacherUser);

            expect(mockCourseRepository.create).toHaveBeenCalledTimes(1);
            expect(mockCourseRepository.create).toHaveBeenCalledWith({
                teacherId: 10,
                title: "Apprendre TypeScript",
                description: "De zéro à héros",
                status: "DRAFT"
            });
            expect(result).toBe(createdCourse);
        });
    });

    describe("listCourses", () => {
        it("filtre uniquement les cours PUBLISHED pour un visiteur anonyme", async () => {
            mockCourseRepository.findAll.mockResolvedValue([]);

            await courseService.listCourses(null);

            expect(mockCourseRepository.findAll).toHaveBeenCalledWith({
                status: "PUBLISHED"
            });
        });

        it("filtre uniquement les cours PUBLISHED pour un LEARNER", async () => {
            mockCourseRepository.findAll.mockResolvedValue([]);

            await courseService.listCourses(learnerUser);

            expect(mockCourseRepository.findAll).toHaveBeenCalledWith({
                status: "PUBLISHED"
            });
        });

        it("inclut les cours PUBLISHED et ses propres cours pour un TEACHER", async () => {
            mockCourseRepository.findAll.mockResolvedValue([]);

            await courseService.listCourses(teacherUser);

            expect(mockCourseRepository.findAll).toHaveBeenCalledWith({
                [Op.or]: [
                    { status: "PUBLISHED" },
                    { teacherId: 10 }
                ]
            });
        });

        it("n'applique aucun filtre de statut pour un ADMIN", async () => {
            mockCourseRepository.findAll.mockResolvedValue([]);

            await courseService.listCourses(adminUser);

            expect(mockCourseRepository.findAll).toHaveBeenCalledWith(undefined);
        });
    });

    describe("getCourseById", () => {
        it("lève NotFoundError si le cours n'existe pas", async () => {
            mockCourseRepository.findById.mockResolvedValue(null);

            await expect(courseService.getCourseById(999, learnerUser)).rejects.toThrow(
                NotFoundError
            );
        });

        it("permet à n'importe qui de consulter un cours PUBLISHED", async () => {
            const publishedCourse = createMockCourse({ status: "PUBLISHED" });
            mockCourseRepository.findById.mockResolvedValue(publishedCourse);

            const result = await courseService.getCourseById(1, null);
            expect(result).toBe(publishedCourse);
        });

        it("permet à l'enseignant propriétaire de consulter son propre cours en DRAFT", async () => {
            const draftCourse = createMockCourse({ status: "DRAFT", teacherId: 10 });
            mockCourseRepository.findById.mockResolvedValue(draftCourse);

            const result = await courseService.getCourseById(1, teacherUser);
            expect(result).toBe(draftCourse);
        });

        it("permet à un ADMIN de consulter un cours en DRAFT", async () => {
            const draftCourse = createMockCourse({ status: "DRAFT", teacherId: 10 });
            mockCourseRepository.findById.mockResolvedValue(draftCourse);

            const result = await courseService.getCourseById(1, adminUser);
            expect(result).toBe(draftCourse);
        });

        it("lève NotFoundError si un utilisateur non propriétaire tente d'accéder à un DRAFT", async () => {
            const draftCourse = createMockCourse({ status: "DRAFT", teacherId: 10 });
            mockCourseRepository.findById.mockResolvedValue(draftCourse);

            await expect(
                courseService.getCourseById(1, otherTeacherUser)
            ).rejects.toThrow(NotFoundError);

            await expect(
                courseService.getCourseById(1, learnerUser)
            ).rejects.toThrow(NotFoundError);

            await expect(
                courseService.getCourseById(1, null)
            ).rejects.toThrow(NotFoundError);
        });
        it("permet à un ADMIN de consulter un cours ARCHIVED", async () => {
    const archivedCourse = createMockCourse({
        status: "ARCHIVED",
        teacherId: 10
    });

    mockCourseRepository.findById.mockResolvedValue(archivedCourse);

    const result = await courseService.getCourseById(1, adminUser);

    expect(result).toBe(archivedCourse);
});
it("refuse à un LEARNER de consulter un cours ARCHIVED", async () => {
    const archivedCourse = createMockCourse({
        status: "ARCHIVED",
        teacherId: 10
    });

    mockCourseRepository.findById.mockResolvedValue(archivedCourse);

    await expect(
        courseService.getCourseById(1, learnerUser)
    ).rejects.toThrow(NotFoundError);
});
    });

    describe("updateCourse", () => {
        it("lève NotFoundError si le cours n'existe pas", async () => {
            mockCourseRepository.findById.mockResolvedValue(null);

            await expect(
                courseService.updateCourse(404, { title: "Nouveau" }, teacherUser)
            ).rejects.toThrow(NotFoundError);
        });

        it("lève ForbiddenError si un autre enseignant tente de modifier le cours", async () => {
            const course = createMockCourse({ teacherId: 10 });
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.updateCourse(1, { title: "Hacked" }, otherTeacherUser)
            ).rejects.toThrow(ForbiddenError);
            expect(mockCourseRepository.update).not.toHaveBeenCalled();
        });

        it("autorise l'enseignant propriétaire à modifier son cours", async () => {
            const course = createMockCourse({ teacherId: 10, title: "Ancien" });
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.update.mockResolvedValue(course);

            await courseService.updateCourse(
                1,
                { title: "Nouveau", description: "Mis à jour" },
                teacherUser
            );

            expect(mockCourseRepository.update).toHaveBeenCalledWith(course, {
                title: "Nouveau",
                description: "Mis à jour"
            });
        });

        it("autorise un ADMIN à modifier n'importe quel cours", async () => {
            const course = createMockCourse({ teacherId: 10 });
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.update.mockResolvedValue(course);

            await courseService.updateCourse(1, { title: "Admin Edit" }, adminUser);

            expect(mockCourseRepository.update).toHaveBeenCalledWith(course, {
                title: "Admin Edit",
                description: undefined
            });
        });

        it("permet de modifier uniquement la catégorie et retourne le cours mis à jour", async () => {
            const course = createMockCourse({ teacherId: 10, category: "other" });
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.update.mockImplementation(async (c, data) => c.update(data));

            const result = await courseService.updateCourse(
                1,
                { category: "Data" },
                teacherUser
            );

            expect(mockCourseRepository.update).toHaveBeenCalledWith(course, {
                category: "Data"
            });
            expect(result).toMatchObject({ category: "Data" });
        });

        it("permet de modifier simultanément le titre, la description et la catégorie", async () => {
            const course = createMockCourse({
                teacherId: 10,
                title: "Ancien",
                description: "Ancienne desc",
                category: "other"
            });
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.update.mockImplementation(async (c, data) => c.update(data));

            const result = await courseService.updateCourse(
                1,
                { title: "Nouveau", description: "Nouvelle desc", category: "Dev" },
                teacherUser
            );

            expect(mockCourseRepository.update).toHaveBeenCalledWith(course, {
                title: "Nouveau",
                description: "Nouvelle desc",
                category: "Dev"
            });
            expect(result).toMatchObject({
                title: "Nouveau",
                description: "Nouvelle desc",
                category: "Dev"
            });
        });

        it("refuse à un autre enseignant de modifier la catégorie du cours", async () => {
            const course = createMockCourse({ teacherId: 10, category: "other" });
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.updateCourse(1, { category: "Dev" }, otherTeacherUser)
            ).rejects.toThrow(ForbiddenError);
            expect(mockCourseRepository.update).not.toHaveBeenCalled();
        });

        it("autorise la modification d'un cours PUBLISHED", async () => {
            const course = createMockCourse({ teacherId: 10, status: "PUBLISHED" });
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.update.mockResolvedValue(course);

            await courseService.updateCourse(1, { title: "Titre publié" }, teacherUser);

            expect(mockCourseRepository.update).toHaveBeenCalledWith(course, {
                title: "Titre publié"
            });
        });

        it("lève BadRequestError si un TEACHER tente de modifier un cours ARCHIVED", async () => {
            const course = createMockCourse({ teacherId: 10, status: "ARCHIVED" });
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.updateCourse(1, { title: "Modif archivée" }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.update).not.toHaveBeenCalled();
        });

        it("lève BadRequestError si un ADMIN tente de modifier un cours ARCHIVED", async () => {
            const course = createMockCourse({ teacherId: 10, status: "ARCHIVED" });
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.updateCourse(1, { title: "Modif admin archivée" }, adminUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.update).not.toHaveBeenCalled();
        });
    });

    describe("deleteCourse", () => {
        it("lève NotFoundError si le cours est introuvable", async () => {
            mockCourseRepository.findById.mockResolvedValue(null);

            await expect(courseService.deleteCourse(404, teacherUser)).rejects.toThrow(
                NotFoundError
            );
        });

        it("lève ForbiddenError si l'utilisateur n'est ni propriétaire ni admin", async () => {
            const course = createMockCourse({ teacherId: 10 });
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.deleteCourse(1, otherTeacherUser)
            ).rejects.toThrow(ForbiddenError);
            expect(mockCourseRepository.delete).not.toHaveBeenCalled();
        });

        it("lève BadRequestError si le cours n'est pas au statut DRAFT", async () => {
            const publishedCourse = createMockCourse({
                teacherId: 10,
                status: "PUBLISHED"
            });
            mockCourseRepository.findById.mockResolvedValue(publishedCourse);

            await expect(courseService.deleteCourse(1, teacherUser)).rejects.toThrow(
                BadRequestError
            );
            expect(mockCourseRepository.delete).not.toHaveBeenCalled();
        });

        it("lève ConflictError si le cours brouillon possède déjà des inscriptions", async () => {
            const draftCourse = createMockCourse({ teacherId: 10, status: "DRAFT" });
            mockCourseRepository.findById.mockResolvedValue(draftCourse);
            mockCourseRepository.countEnrollments.mockResolvedValue(2);

            await expect(courseService.deleteCourse(1, teacherUser)).rejects.toThrow(
                ConflictError
            );
            expect(mockCourseRepository.delete).not.toHaveBeenCalled();
        });

        it("supprime le cours DRAFT sans inscriptions avec succès", async () => {
            const draftCourse = createMockCourse({ teacherId: 10, status: "DRAFT" });
            mockCourseRepository.findById.mockResolvedValue(draftCourse);
            mockCourseRepository.countEnrollments.mockResolvedValue(0);

            await courseService.deleteCourse(1, teacherUser);

            expect(mockCourseRepository.delete).toHaveBeenCalledWith(draftCourse);
        });
        it("autorise un ADMIN à supprimer un cours DRAFT sans inscriptions", async () => {
    const draftCourse = createMockCourse({
        teacherId: 10,
        status: "DRAFT"
    });

    mockCourseRepository.findById.mockResolvedValue(draftCourse);
    mockCourseRepository.countEnrollments.mockResolvedValue(0);

    await courseService.deleteCourse(1, adminUser);

    expect(mockCourseRepository.delete).toHaveBeenCalledWith(draftCourse);
});
    });

    describe("publishCourse", () => {
        it("lève NotFoundError si le cours n'existe pas", async () => {
            mockCourseRepository.findById.mockResolvedValue(null);

            await expect(courseService.publishCourse(404, teacherUser)).rejects.toThrow(
                NotFoundError
            );
        });

        it("lève ForbiddenError si un autre enseignant tente de publier", async () => {
            const course = createMockCourse({ teacherId: 10, status: "DRAFT" });
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.publishCourse(1, otherTeacherUser)
            ).rejects.toThrow(ForbiddenError);
        });

        it("lève ConflictError si le cours est déjà PUBLISHED", async () => {
            const course = createMockCourse({ teacherId: 10, status: "PUBLISHED" });
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(courseService.publishCourse(1, teacherUser)).rejects.toThrow(
                ConflictError
            );
        });

        it("lève BadRequestError si le cours est ARCHIVED", async () => {
            const course = createMockCourse({ teacherId: 10, status: "ARCHIVED" });
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(courseService.publishCourse(1, teacherUser)).rejects.toThrow(
                BadRequestError
            );
        });

        it("lève BadRequestError si le cours ne possède aucun module et ne modifie pas le statut", async () => {
            const course = createMockCourse({
                teacherId: 10,
                status: "DRAFT",
                modules: []
            });
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(courseService.publishCourse(1, teacherUser)).rejects.toThrow(
                BadRequestError
            );
            expect(mockCourseRepository.update).not.toHaveBeenCalled();
        });

        it("lève BadRequestError si le cours possède un module sans leçon et ne modifie pas le statut", async () => {
            const course = createMockCourse({
                teacherId: 10,
                status: "DRAFT",
                modules: [{ id: 1, lessons: [] }]
            });
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(courseService.publishCourse(1, teacherUser)).rejects.toThrow(
                BadRequestError
            );
            expect(mockCourseRepository.update).not.toHaveBeenCalled();
        });

        it("lève BadRequestError si le cours possède plusieurs modules sans aucune leçon", async () => {
            const course = createMockCourse({
                teacherId: 10,
                status: "DRAFT",
                modules: [
                    { id: 1, lessons: [] },
                    { id: 2, lessons: [] }
                ]
            });
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(courseService.publishCourse(1, teacherUser)).rejects.toThrow(
                BadRequestError
            );
            expect(mockCourseRepository.update).not.toHaveBeenCalled();
        });

        it("publie un cours DRAFT avec succès lorsqu'au moins un module contient une leçon", async () => {
            const course = createMockCourse({
                teacherId: 10,
                status: "DRAFT",
                modules: [
                    { id: 1, lessons: [] },
                    { id: 2, lessons: [{ id: 10 }] }
                ]
            });
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.update.mockResolvedValue(course);

            await courseService.publishCourse(1, teacherUser);

            expect(mockCourseRepository.update).toHaveBeenCalledWith(course, {
                status: "PUBLISHED"
            });
        });

        it("autorise un ADMIN à publier le cours DRAFT d'un autre enseignant s'il contient module et leçon", async () => {
            const course = createMockCourse({
                teacherId: 10,
                status: "DRAFT",
                modules: [{ id: 1, lessons: [{ id: 10 }] }]
            });

            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.update.mockResolvedValue(course);

            await courseService.publishCourse(1, adminUser);

            expect(mockCourseRepository.update).toHaveBeenCalledWith(course, {
                status: "PUBLISHED"
            });
        });
    });

    describe("addModule", () => {
        function createTrackedMod(id: number, uuid: string, position: number) {
            const attrs: Record<string, unknown> = { id, uuid, courseId: 1, position };
            return {
                attrs,
                get: vi.fn((key: string) => attrs[key])
            };
        }

        it("lève NotFoundError si le cours parent n'existe pas", async () => {
            mockCourseRepository.findCourseForLock.mockResolvedValue(null);

            await expect(
                courseService.addModule(404, { title: "Mod" }, teacherUser)
            ).rejects.toThrow(NotFoundError);
        });

        it("lève ForbiddenError si un autre enseignant tente d'ajouter un module", async () => {
            const course = createMockCourse({ teacherId: 10 });
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);

            await expect(
                courseService.addModule(1, { title: "Mod" }, otherTeacherUser)
            ).rejects.toThrow(ForbiddenError);
            expect(mockCourseRepository.createModule).not.toHaveBeenCalled();
        });

        it("crée un module à la position 1, intermédiaire, dernière et N+1 tout en gardant IDs/UUID et contiguïté 1..N+1", async () => {
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.updateModulePosition.mockImplementation(async (mod, pos) => {
                mod.attrs.position = pos;
                return mod;
            });
            mockCourseRepository.createModule.mockImplementation(async (data) => ({
                id: 99,
                ...data
            }));

            // 1. Position 1 sur [1, 2, 3] -> M1(2), M2(3), M3(4), Nouveau(1)
            const m1 = createTrackedMod(11, "u-11", 1);
            const m2 = createTrackedMod(12, "u-12", 2);
            const m3 = createTrackedMod(13, "u-13", 3);
            mockCourseRepository.findModulesByCourseId.mockResolvedValueOnce([m1, m2, m3]);

            await courseService.addModule(1, { title: "Pos 1", position: 1 }, teacherUser);
            expect(m1.attrs.id).toBe(11);
            expect(m1.attrs.uuid).toBe("u-11");
            expect([m1.attrs.position, m2.attrs.position, m3.attrs.position]).toEqual([2, 3, 4]);
            expect(mockCourseRepository.createModule).toHaveBeenLastCalledWith(
                { courseId: 1, title: "Pos 1", position: 1 },
                { transaction: mockTransaction }
            );

            // 2. Position intermédiaire (2) sur [1, 2, 3] -> M1(1), M2(3), M3(4), Nouveau(2)
            const a1 = createTrackedMod(11, "u-11", 1);
            const a2 = createTrackedMod(12, "u-12", 2);
            const a3 = createTrackedMod(13, "u-13", 3);
            mockCourseRepository.findModulesByCourseId.mockResolvedValueOnce([a1, a2, a3]);

            await courseService.addModule(1, { title: "Pos 2", position: 2 }, teacherUser);
            expect([a1.attrs.position, a2.attrs.position, a3.attrs.position]).toEqual([1, 3, 4]);
            expect(mockCourseRepository.createModule).toHaveBeenLastCalledWith(
                { courseId: 1, title: "Pos 2", position: 2 },
                { transaction: mockTransaction }
            );

            // 3. Dernière position (3) sur [1, 2, 3] -> M1(1), M2(2), M3(4), Nouveau(3)
            const b1 = createTrackedMod(11, "u-11", 1);
            const b2 = createTrackedMod(12, "u-12", 2);
            const b3 = createTrackedMod(13, "u-13", 3);
            mockCourseRepository.findModulesByCourseId.mockResolvedValueOnce([b1, b2, b3]);

            await courseService.addModule(1, { title: "Pos 3", position: 3 }, teacherUser);
            expect([b1.attrs.position, b2.attrs.position, b3.attrs.position]).toEqual([1, 2, 4]);
            expect(mockCourseRepository.createModule).toHaveBeenLastCalledWith(
                { courseId: 1, title: "Pos 3", position: 3 },
                { transaction: mockTransaction }
            );

            // 4. Position N+1 (4) sur [1, 2, 3] -> M1(1), M2(2), M3(3), Nouveau(4)
            const c1 = createTrackedMod(11, "u-11", 1);
            const c2 = createTrackedMod(12, "u-12", 2);
            const c3 = createTrackedMod(13, "u-13", 3);
            mockCourseRepository.findModulesByCourseId.mockResolvedValueOnce([c1, c2, c3]);

            await courseService.addModule(1, { title: "Pos 4", position: 4 }, teacherUser);
            expect([c1.attrs.position, c2.attrs.position, c3.attrs.position]).toEqual([1, 2, 3]);
            expect(mockCourseRepository.createModule).toHaveBeenLastCalledWith(
                { courseId: 1, title: "Pos 4", position: 4 },
                { transaction: mockTransaction }
            );
        });

        it("lève 400 BadRequestError si la position demandée dépasse N + 1 (ex: N + 2 ou 10)", async () => {
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            const m1 = createTrackedMod(11, "u-11", 1);
            const m2 = createTrackedMod(12, "u-12", 2);
            const m3 = createTrackedMod(13, "u-13", 3);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([m1, m2, m3]);

            await expect(
                courseService.addModule(1, { title: "Trop loin", position: 5 }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            await expect(
                courseService.addModule(1, { title: "Trou", position: 10 }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.createModule).not.toHaveBeenCalled();
            expect(mockCourseRepository.updateModulePosition).not.toHaveBeenCalled();
        });

        it("sans position explicite, ajoute à la fin (N + 1) et normalise d'éventuels trous historiques [1, 2, 5]", async () => {
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            const m1 = createTrackedMod(11, "u-11", 1);
            const m2 = createTrackedMod(12, "u-12", 2);
            const m3 = createTrackedMod(13, "u-13", 5);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([m1, m2, m3]);
            mockCourseRepository.updateModulePosition.mockImplementation(async (mod, pos) => {
                mod.attrs.position = pos;
                return mod;
            });
            mockCourseRepository.createModule.mockResolvedValue({ id: 14, position: 4 });

            await courseService.addModule(1, { title: "Fin normalisée" }, teacherUser);

            expect(mockCourseRepository.findCourseForLock).toHaveBeenCalledWith(1, {
                transaction: mockTransaction
            });
            expect([m1.attrs.position, m2.attrs.position, m3.attrs.position]).toEqual([1, 2, 3]);
            expect(mockCourseRepository.createModule).toHaveBeenCalledWith(
                { courseId: 1, title: "Fin normalisée", position: 4 },
                { transaction: mockTransaction }
            );
        });

        it("autorise un ADMIN à ajouter un module au cours d'un autre enseignant et sur un cours PUBLISHED", async () => {
            const course = createMockCourse({ id: 1, teacherId: 10, status: "PUBLISHED" });
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([]);
            mockCourseRepository.createModule.mockResolvedValue({ id: 102, position: 1 });

            await courseService.addModule(
                1,
                { title: "Module administrateur" },
                adminUser
            );

            expect(mockCourseRepository.createModule).toHaveBeenCalledWith(
                {
                    courseId: 1,
                    title: "Module administrateur",
                    position: 1
                },
                { transaction: mockTransaction }
            );
        });

        it("lève BadRequestError si un TEACHER ou ADMIN tente d'ajouter un module à un cours ARCHIVED", async () => {
            const course = createMockCourse({ id: 1, teacherId: 10, status: "ARCHIVED" });
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);

            await expect(
                courseService.addModule(1, { title: "Mod archivé" }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            await expect(
                courseService.addModule(1, { title: "Mod admin archivé" }, adminUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.createModule).not.toHaveBeenCalled();
        });
    });

    describe("addLesson", () => {
        function createTrackedLesson(id: number, uuid: string, position: number) {
            const attrs: Record<string, unknown> = { id, uuid, moduleId: 101, position };
            return {
                attrs,
                get: vi.fn((key: string) => attrs[key])
            };
        }

        it("lève NotFoundError si le module n'existe pas", async () => {
            mockCourseRepository.findModuleForLock.mockResolvedValue(null);

            await expect(
                courseService.addLesson(404, { title: "L1", content: "C1" }, teacherUser)
            ).rejects.toThrow(NotFoundError);
        });

        it("lève NotFoundError si le cours parent du module n'existe pas", async () => {
            const moduleItem = createMockModule({ courseId: 99 });
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(null);

            await expect(
                courseService.addLesson(101, { title: "L1", content: "C1" }, teacherUser)
            ).rejects.toThrow(NotFoundError);
        });

        it("lève ForbiddenError si l'utilisateur n'est pas autorisé sur le cours parent", async () => {
            const moduleItem = createMockModule({ courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10 });
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.addLesson(101, { title: "L1", content: "C1" }, otherTeacherUser)
            ).rejects.toThrow(ForbiddenError);
            expect(mockCourseRepository.createLesson).not.toHaveBeenCalled();
        });

        it("crée une leçon à la position 1, intermédiaire, dernière et N+1 en gardant IDs/UUID et contiguïté 1..N+1", async () => {
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.updateLessonPosition.mockImplementation(async (les, pos) => {
                les.attrs.position = pos;
                return les;
            });
            mockCourseRepository.createLesson.mockImplementation(async (data) => ({
                id: 999,
                ...data
            }));

            // 1. Position 1 sur [1, 2, 3]
            const l1 = createTrackedLesson(21, "lu-21", 1);
            const l2 = createTrackedLesson(22, "lu-22", 2);
            const l3 = createTrackedLesson(23, "lu-23", 3);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValueOnce([l1, l2, l3]);

            await courseService.addLesson(
                101,
                { title: "Pos 1", content: "C1", position: 1 },
                teacherUser
            );
            expect(l1.attrs.id).toBe(21);
            expect(l1.attrs.uuid).toBe("lu-21");
            expect([l1.attrs.position, l2.attrs.position, l3.attrs.position]).toEqual([2, 3, 4]);
            expect(mockCourseRepository.createLesson).toHaveBeenLastCalledWith(
                { moduleId: 101, title: "Pos 1", content: "C1", position: 1 },
                { transaction: mockTransaction }
            );

            // 2. Position intermédiaire (2) sur [1, 2, 3]
            const a1 = createTrackedLesson(21, "lu-21", 1);
            const a2 = createTrackedLesson(22, "lu-22", 2);
            const a3 = createTrackedLesson(23, "lu-23", 3);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValueOnce([a1, a2, a3]);

            await courseService.addLesson(
                101,
                { title: "Pos 2", content: "C2", position: 2 },
                teacherUser
            );
            expect([a1.attrs.position, a2.attrs.position, a3.attrs.position]).toEqual([1, 3, 4]);

            // 3. Dernière position (3) sur [1, 2, 3]
            const b1 = createTrackedLesson(21, "lu-21", 1);
            const b2 = createTrackedLesson(22, "lu-22", 2);
            const b3 = createTrackedLesson(23, "lu-23", 3);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValueOnce([b1, b2, b3]);

            await courseService.addLesson(
                101,
                { title: "Pos 3", content: "C3", position: 3 },
                teacherUser
            );
            expect([b1.attrs.position, b2.attrs.position, b3.attrs.position]).toEqual([1, 2, 4]);

            // 4. Position N+1 (4) sur [1, 2, 3]
            const c1 = createTrackedLesson(21, "lu-21", 1);
            const c2 = createTrackedLesson(22, "lu-22", 2);
            const c3 = createTrackedLesson(23, "lu-23", 3);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValueOnce([c1, c2, c3]);

            await courseService.addLesson(
                101,
                { title: "Pos 4", content: "C4", position: 4 },
                teacherUser
            );
            expect([c1.attrs.position, c2.attrs.position, c3.attrs.position]).toEqual([1, 2, 3]);
            expect(mockCourseRepository.createLesson).toHaveBeenLastCalledWith(
                { moduleId: 101, title: "Pos 4", content: "C4", position: 4 },
                { transaction: mockTransaction }
            );
        });

        it("lève 400 BadRequestError si la position demandée dépasse N + 1 (ex: N + 2)", async () => {
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            const l1 = createTrackedLesson(21, "lu-21", 1);
            const l2 = createTrackedLesson(22, "lu-22", 2);
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([l1, l2]);

            await expect(
                courseService.addLesson(101, { title: "Trop loin", content: "C", position: 4 }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.createLesson).not.toHaveBeenCalled();
            expect(mockCourseRepository.updateLessonPosition).not.toHaveBeenCalled();
        });

        it("sans position explicite, ajoute à la fin (N + 1) et normalise les trous historiques [1, 2, 5]", async () => {
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "PUBLISHED" });
            const l1 = createTrackedLesson(21, "lu-21", 1);
            const l2 = createTrackedLesson(22, "lu-22", 2);
            const l3 = createTrackedLesson(23, "lu-23", 5);
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([l1, l2, l3]);
            mockCourseRepository.updateLessonPosition.mockImplementation(async (les, pos) => {
                les.attrs.position = pos;
                return les;
            });
            mockCourseRepository.createLesson.mockResolvedValue({ id: 24, position: 4 });

            await courseService.addLesson(
                101,
                { title: "Leçon fin", content: "Contenu" },
                adminUser
            );

            expect(mockCourseRepository.findModuleForLock).toHaveBeenCalledWith(101, {
                transaction: mockTransaction
            });
            expect([l1.attrs.position, l2.attrs.position, l3.attrs.position]).toEqual([1, 2, 3]);
            expect(mockCourseRepository.createLesson).toHaveBeenCalledWith(
                { moduleId: 101, title: "Leçon fin", content: "Contenu", position: 4 },
                { transaction: mockTransaction }
            );
        });

        it("lève BadRequestError si un TEACHER ou ADMIN tente d'ajouter une leçon à un cours ARCHIVED", async () => {
            const moduleItem = createMockModule({ courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "ARCHIVED" });
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.addLesson(101, { title: "Leçon archivée", content: "Contenu" }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            await expect(
                courseService.addLesson(101, { title: "Leçon admin archivée", content: "Contenu" }, adminUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.createLesson).not.toHaveBeenCalled();
        });
    });

    describe("Support UUID", () => {
        const courseUuid = "550e8400-e29b-41d4-a716-446655440000";
        const moduleUuid = "660e8400-e29b-41d4-a716-446655440000";

        it("résout getCourseById avec un UUID de cours", async () => {
            const publishedCourse = createMockCourse({
                id: 12,
                uuid: courseUuid,
                status: "PUBLISHED"
            });
            mockCourseRepository.findById.mockResolvedValue(publishedCourse);

            const result = await courseService.getCourseById(courseUuid);

            expect(mockCourseRepository.findById).toHaveBeenCalledWith(courseUuid);
            expect(result.get("id")).toBe(12);
            expect(result.get("uuid")).toBe(courseUuid);
        });

        it("utilise l'identifiant numérique interne pour deleteCourse même avec un UUID", async () => {
            const draftCourse = createMockCourse({
                id: 12,
                uuid: courseUuid,
                status: "DRAFT",
                teacherId: 10
            });
            mockCourseRepository.findById.mockResolvedValue(draftCourse);
            mockCourseRepository.countEnrollments.mockResolvedValue(0);

            await courseService.deleteCourse(courseUuid, teacherUser);

            expect(mockCourseRepository.findById).toHaveBeenCalledWith(courseUuid);
            expect(mockCourseRepository.countEnrollments).toHaveBeenCalledWith(12);
            expect(mockCourseRepository.delete).toHaveBeenCalledWith(draftCourse);
        });

        it("utilise l'identifiant numérique interne pour addModule même avec un UUID de cours", async () => {
            const course = createMockCourse({
                id: 12,
                uuid: courseUuid,
                teacherId: 10
            });
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([]);
            mockCourseRepository.createModule.mockResolvedValue({ id: 101 });

            await courseService.addModule(courseUuid, { title: "Nouveau module" }, teacherUser);

            expect(mockCourseRepository.findCourseForLock).toHaveBeenCalledWith(courseUuid, {
                transaction: mockTransaction
            });
            expect(mockCourseRepository.createModule).toHaveBeenCalledWith(
                expect.objectContaining({
                    courseId: 12,
                    title: "Nouveau module",
                    position: 1
                }),
                { transaction: mockTransaction }
            );
        });

        it("résout addLesson avec un UUID de module et utilise l'identifiant numérique interne du module", async () => {
            const moduleItem = createMockModule({
                id: 101,
                uuid: moduleUuid,
                courseId: 12
            });
            const course = createMockCourse({
                id: 12,
                teacherId: 10
            });
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([]);
            mockCourseRepository.createLesson.mockResolvedValue({ id: 501 });

            await courseService.addLesson(
                moduleUuid,
                { title: "Nouvelle leçon", content: "Contenu" },
                teacherUser
            );

            expect(mockCourseRepository.findModuleForLock).toHaveBeenCalledWith(moduleUuid, {
                transaction: mockTransaction
            });
            expect(mockCourseRepository.createLesson).toHaveBeenCalledWith(
                expect.objectContaining({
                    moduleId: 101,
                    title: "Nouvelle leçon",
                    position: 1
                }),
                { transaction: mockTransaction }
            );
        });
    });

    describe("updateModule", () => {
        it("lève NotFoundError si le module n'existe pas", async () => {
            mockCourseRepository.findModuleById.mockResolvedValue(null);

            await expect(
                courseService.updateModule(404, { title: "Modifié" }, teacherUser)
            ).rejects.toThrow(NotFoundError);
            expect(mockCourseRepository.updateModule).not.toHaveBeenCalled();
        });

        it("lève ForbiddenError si un autre TEACHER tente de modifier le module", async () => {
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.updateModule(101, { title: "Hack" }, otherTeacherUser)
            ).rejects.toThrow(ForbiddenError);
            expect(mockCourseRepository.updateModule).not.toHaveBeenCalled();
        });

        it("lève BadRequestError si le cours parent est ARCHIVED", async () => {
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "ARCHIVED" });
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.updateModule(101, { title: "Modif archivée" }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            await expect(
                courseService.updateModule(101, { title: "Modif admin archivée" }, adminUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.updateModule).not.toHaveBeenCalled();
        });

        it("autorise le TEACHER propriétaire à modifier un module sur un cours DRAFT", async () => {
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.updateModule.mockResolvedValue(moduleItem);

            await courseService.updateModule(
                101,
                { title: "Titre module", description: "Nouvelle desc" },
                teacherUser
            );

            expect(mockCourseRepository.updateModule).toHaveBeenCalledWith(moduleItem, {
                title: "Titre module",
                description: "Nouvelle desc"
            });
        });

        it("autorise un ADMIN à modifier un module sur un cours PUBLISHED (sans toucher aux inscriptions/progressions)", async () => {
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "PUBLISHED" });
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.updateModule.mockResolvedValue(moduleItem);

            await courseService.updateModule(101, { title: "Module publié" }, adminUser);

            expect(mockCourseRepository.updateModule).toHaveBeenCalledWith(moduleItem, {
                title: "Module publié"
            });
            expect(mockCourseRepository.countEnrollments).not.toHaveBeenCalled();
        });
    });

    describe("updateLesson", () => {
        function createMockLesson(overrides: Record<string, unknown> = {}) {
            const attributes: Record<string, unknown> = {
                id: 201,
                moduleId: 101,
                title: "Leçon initiale",
                content: "Contenu initial",
                position: 1,
                ...overrides
            };
            return {
                get: vi.fn((key: string) => attributes[key])
            };
        }

        it("lève NotFoundError si la leçon n'existe pas", async () => {
            mockCourseRepository.findLessonById.mockResolvedValue(null);

            await expect(
                courseService.updateLesson(404, { title: "Modifiée" }, teacherUser)
            ).rejects.toThrow(NotFoundError);
            expect(mockCourseRepository.updateLesson).not.toHaveBeenCalled();
        });

        it("lève ForbiddenError si un autre TEACHER tente de modifier la leçon", async () => {
            const lessonItem = createMockLesson({ id: 201, moduleId: 101 });
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            mockCourseRepository.findLessonById.mockResolvedValue(lessonItem);
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.updateLesson(201, { title: "Hack" }, otherTeacherUser)
            ).rejects.toThrow(ForbiddenError);
            expect(mockCourseRepository.updateLesson).not.toHaveBeenCalled();
        });

        it("lève BadRequestError si le cours parent est ARCHIVED (TEACHER et ADMIN)", async () => {
            const lessonItem = createMockLesson({ id: 201, moduleId: 101 });
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "ARCHIVED" });
            mockCourseRepository.findLessonById.mockResolvedValue(lessonItem);
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.updateLesson(201, { content: "Nouveau" }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            await expect(
                courseService.updateLesson(201, { content: "Nouveau" }, adminUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.updateLesson).not.toHaveBeenCalled();
        });

        it("autorise la modification d'une leçon sur un cours DRAFT et PUBLISHED sans altérer les progressions", async () => {
            const lessonItem = createMockLesson({ id: 201, moduleId: 101 });
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const draftCourse = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            const publishedCourse = createMockCourse({ id: 1, teacherId: 10, status: "PUBLISHED" });

            mockCourseRepository.findLessonById.mockResolvedValue(lessonItem);
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.updateLesson.mockResolvedValue(lessonItem);

            mockCourseRepository.findById.mockResolvedValueOnce(draftCourse);
            await courseService.updateLesson(
                201,
                { title: "Titre DRAFT", content: "Contenu DRAFT" },
                teacherUser
            );
            expect(mockCourseRepository.updateLesson).toHaveBeenCalledWith(lessonItem, {
                title: "Titre DRAFT",
                content: "Contenu DRAFT"
            });

            mockCourseRepository.findById.mockResolvedValueOnce(publishedCourse);
            await courseService.updateLesson(
                201,
                { content: "Contenu PUBLISHED" },
                adminUser
            );
            expect(mockCourseRepository.updateLesson).toHaveBeenCalledWith(lessonItem, {
                content: "Contenu PUBLISHED"
            });
        });
    });

    describe("reorderModules", () => {
        const mod1Uuid = "11111111-1111-4111-8111-111111111111";
        const mod2Uuid = "22222222-2222-4222-8222-222222222222";
        const mod3Uuid = "33333333-3333-4333-8333-333333333333";

        function createTrackedModule(id: number, uuid: string, position: number) {
            const attrs: Record<string, unknown> = { id, uuid, courseId: 1, position };
            return {
                attrs,
                get: vi.fn((key: string) => attrs[key])
            };
        }

        it("lève NotFoundError si le cours n'existe pas", async () => {
            mockCourseRepository.findCourseForLock.mockResolvedValue(null);

            await expect(
                courseService.reorderModules(404, { moduleIds: [1] }, teacherUser)
            ).rejects.toThrow(NotFoundError);
        });

        it("lève ForbiddenError si un autre TEACHER tente de réordonner", async () => {
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);

            await expect(
                courseService.reorderModules(1, { moduleIds: [1] }, otherTeacherUser)
            ).rejects.toThrow(ForbiddenError);
            expect(mockCourseRepository.updateModulePosition).not.toHaveBeenCalled();
        });

        it("lève BadRequestError si le cours est ARCHIVED (TEACHER et ADMIN)", async () => {
            const course = createMockCourse({ id: 1, teacherId: 10, status: "ARCHIVED" });
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);

            await expect(
                courseService.reorderModules(1, { moduleIds: [1] }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            await expect(
                courseService.reorderModules(1, { moduleIds: [1] }, adminUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.updateModulePosition).not.toHaveBeenCalled();
        });

        it("rejette les doublons numériques, doublons mixtes ID/UUID, identifiants manquants et identifiants étrangers", async () => {
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            const m1 = createTrackedModule(1, mod1Uuid, 1);
            const m2 = createTrackedModule(2, mod2Uuid, 2);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([m1, m2]);

            // Doublon numérique
            await expect(
                courseService.reorderModules(1, { moduleIds: [1, 1] }, teacherUser)
            ).rejects.toThrow(BadRequestError);

            // Doublon mixte ID + UUID
            await expect(
                courseService.reorderModules(1, { moduleIds: [1, mod1Uuid] }, teacherUser)
            ).rejects.toThrow(BadRequestError);

            // Liste incomplète (manquant)
            await expect(
                courseService.reorderModules(1, { moduleIds: [1] }, teacherUser)
            ).rejects.toThrow(BadRequestError);

            // Identifiant inexistant ou d'un autre cours
            await expect(
                courseService.reorderModules(1, { moduleIds: [1, 999] }, teacherUser)
            ).rejects.toThrow(BadRequestError);

            expect(mockCourseRepository.updateModulePosition).not.toHaveBeenCalled();
        });

        it("réordonne en deux passes (positions temporaires puis 1..N contiguës) sur DRAFT et PUBLISHED avec ID et UUID mixtes", async () => {
            const course = createMockCourse({ id: 1, teacherId: 10, status: "PUBLISHED" });
            const m1 = createTrackedModule(1, mod1Uuid, 1);
            const m2 = createTrackedModule(2, mod2Uuid, 2);
            const m3 = createTrackedModule(3, mod3Uuid, 3);

            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([m1, m2, m3]);
            mockCourseRepository.updateModulePosition.mockImplementation(
                async (mod, pos) => {
                    mod.attrs.position = pos;
                    return mod;
                }
            );

            await courseService.reorderModules(
                1,
                { moduleIds: [3, mod1Uuid, 2] },
                adminUser
            );

            expect(mockCourseRepository.findCourseForLock).toHaveBeenCalledWith(1, {
                transaction: mockTransaction
            });
            expect(mockCourseRepository.findModulesByCourseId).toHaveBeenCalledWith(1, {
                transaction: mockTransaction,
                lock: mockTransaction.LOCK.UPDATE
            });

            // Passe 1 (offset = 1003) puis Passe 2 (1..3)
            expect(mockCourseRepository.updateModulePosition).toHaveBeenNthCalledWith(
                1, m3, 1004, { transaction: mockTransaction }
            );
            expect(mockCourseRepository.updateModulePosition).toHaveBeenNthCalledWith(
                2, m1, 1005, { transaction: mockTransaction }
            );
            expect(mockCourseRepository.updateModulePosition).toHaveBeenNthCalledWith(
                3, m2, 1006, { transaction: mockTransaction }
            );
            expect(mockCourseRepository.updateModulePosition).toHaveBeenNthCalledWith(
                4, m3, 1, { transaction: mockTransaction }
            );
            expect(mockCourseRepository.updateModulePosition).toHaveBeenNthCalledWith(
                5, m1, 2, { transaction: mockTransaction }
            );
            expect(mockCourseRepository.updateModulePosition).toHaveBeenNthCalledWith(
                6, m2, 3, { transaction: mockTransaction }
            );
            expect(m3.attrs.position).toBe(1);
            expect(m1.attrs.position).toBe(2);
            expect(m2.attrs.position).toBe(3);
            expect(mockCourseRepository.countEnrollments).not.toHaveBeenCalled();
        });

        it("propage l'erreur pour déclencher le rollback complet si une mise à jour échoue en milieu de transaction", async () => {
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            const m1 = createTrackedModule(1, mod1Uuid, 1);
            const m2 = createTrackedModule(2, mod2Uuid, 2);

            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([m1, m2]);
            mockCourseRepository.updateModulePosition
                .mockResolvedValueOnce(m2)
                .mockRejectedValueOnce(new Error("DB write failure"));

            await expect(
                courseService.reorderModules(1, { moduleIds: [2, 1] }, teacherUser)
            ).rejects.toThrow("DB write failure");
            expect(sequelizeTransaction).toHaveBeenCalledTimes(1);
        });
    });

    describe("reorderLessons", () => {
        const les1Uuid = "44444444-4444-4444-8444-444444444444";
        const les2Uuid = "55555555-5555-4555-8555-555555555555";

        function createTrackedLesson(id: number, uuid: string, position: number) {
            const attrs: Record<string, unknown> = { id, uuid, moduleId: 101, position };
            return {
                attrs,
                get: vi.fn((key: string) => attrs[key])
            };
        }

        it("lève NotFoundError si le module n'existe pas", async () => {
            mockCourseRepository.findModuleForLock.mockResolvedValue(null);

            await expect(
                courseService.reorderLessons(404, { lessonIds: [1] }, teacherUser)
            ).rejects.toThrow(NotFoundError);
        });

        it("lève ForbiddenError si un autre TEACHER tente de réordonner", async () => {
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.reorderLessons(101, { lessonIds: [1] }, otherTeacherUser)
            ).rejects.toThrow(ForbiddenError);
            expect(mockCourseRepository.updateLessonPosition).not.toHaveBeenCalled();
        });

        it("lève BadRequestError si le cours parent est ARCHIVED (TEACHER et ADMIN)", async () => {
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "ARCHIVED" });
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);

            await expect(
                courseService.reorderLessons(101, { lessonIds: [1] }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            await expect(
                courseService.reorderLessons(101, { lessonIds: [1] }, adminUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.updateLessonPosition).not.toHaveBeenCalled();
        });

        it("rejette les doublons mixtes ID/UUID, identifiants manquants et étrangers", async () => {
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "PUBLISHED" });
            const l1 = createTrackedLesson(10, les1Uuid, 1);
            const l2 = createTrackedLesson(20, les2Uuid, 2);
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([l1, l2]);

            await expect(
                courseService.reorderLessons(101, { lessonIds: [10, les1Uuid] }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            await expect(
                courseService.reorderLessons(101, { lessonIds: [10] }, teacherUser)
            ).rejects.toThrow(BadRequestError);
            await expect(
                courseService.reorderLessons(101, { lessonIds: [10, 999] }, teacherUser)
            ).rejects.toThrow(BadRequestError);
        });

        it("réordonne en deux passes (1..N) avec verrouillage du module et propage les erreurs pour rollback", async () => {
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "PUBLISHED" });
            const l1 = createTrackedLesson(10, les1Uuid, 1);
            const l2 = createTrackedLesson(20, les2Uuid, 2);

            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findById.mockResolvedValue(course);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([l1, l2]);
            mockCourseRepository.updateLessonPosition.mockImplementation(
                async (les, pos) => {
                    les.attrs.position = pos;
                    return les;
                }
            );

            await courseService.reorderLessons(
                101,
                { lessonIds: [les2Uuid, 10] },
                teacherUser
            );

            expect(mockCourseRepository.findModuleForLock).toHaveBeenCalledWith(101, {
                transaction: mockTransaction
            });
            expect(mockCourseRepository.findLessonsByModuleId).toHaveBeenCalledWith(101, {
                transaction: mockTransaction,
                lock: mockTransaction.LOCK.UPDATE
            });
            expect(l2.attrs.position).toBe(1);
            expect(l1.attrs.position).toBe(2);

            // Simulation d'échec à mi-parcours -> rollback
            mockCourseRepository.updateLessonPosition
                .mockResolvedValueOnce(l2)
                .mockRejectedValueOnce(new Error("DB lesson failure"));

            await expect(
                courseService.reorderLessons(101, { lessonIds: [20, 10] }, teacherUser)
            ).rejects.toThrow("DB lesson failure");
        });
    });

    describe("deleteLesson", () => {
        const les2Uuid = "77777777-7777-4777-8777-777777777777";

        function createTrackedLesson(id: number, uuid: string, position: number) {
            const attrs: Record<string, unknown> = { id, uuid, moduleId: 101, position };
            return {
                attrs,
                get: vi.fn((key: string) => attrs[key])
            };
        }

        it("lève NotFoundError si la leçon n'existe pas", async () => {
            mockCourseRepository.findLessonById.mockResolvedValue(null);

            await expect(
                courseService.deleteLesson(404, teacherUser)
            ).rejects.toThrow(NotFoundError);
            expect(mockCourseRepository.deleteLesson).not.toHaveBeenCalled();
        });

        it("lève ForbiddenError si un autre TEACHER tente de supprimer la leçon", async () => {
            const l1 = createTrackedLesson(10, "u-10", 1);
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });

            mockCourseRepository.findLessonById.mockResolvedValue(l1);
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);

            await expect(
                courseService.deleteLesson(10, otherTeacherUser)
            ).rejects.toThrow(ForbiddenError);
            expect(mockCourseRepository.deleteLesson).not.toHaveBeenCalled();
            expect(mockCourseRepository.updateLessonPosition).not.toHaveBeenCalled();
        });

        it("lève BadRequestError si le cours est ARCHIVED (TEACHER et ADMIN)", async () => {
            const l1 = createTrackedLesson(10, "u-10", 1);
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "ARCHIVED" });

            mockCourseRepository.findLessonById.mockResolvedValue(l1);
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);

            await expect(
                courseService.deleteLesson(10, teacherUser)
            ).rejects.toThrow(BadRequestError);
            await expect(
                courseService.deleteLesson(10, adminUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.deleteLesson).not.toHaveBeenCalled();
            expect(mockCourseRepository.updateLessonPosition).not.toHaveBeenCalled();
        });

        it("lève ConflictError (409) si le cours possède des inscriptions (même pour ADMIN)", async () => {
            const l1 = createTrackedLesson(10, "u-10", 1);
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "PUBLISHED" });

            mockCourseRepository.findLessonById.mockResolvedValue(l1);
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([l1]);
            mockCourseRepository.countEnrollments.mockResolvedValue(1);

            await expect(
                courseService.deleteLesson(10, teacherUser)
            ).rejects.toThrow(ConflictError);
            await expect(
                courseService.deleteLesson(10, adminUser)
            ).rejects.toThrow(ConflictError);
            expect(mockCourseRepository.deleteLesson).not.toHaveBeenCalled();
            expect(mockCourseRepository.updateLessonPosition).not.toHaveBeenCalled();
        });

        it("lève ConflictError (409) si une entrée LessonProgress existe (isCompleted=true ou isCompleted=false)", async () => {
            const l1 = createTrackedLesson(10, "u-10", 1);
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });

            mockCourseRepository.findLessonById.mockResolvedValue(l1);
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([l1]);
            mockCourseRepository.countEnrollments.mockResolvedValue(0);
            mockCourseRepository.countLessonProgress.mockResolvedValue(1);

            await expect(
                courseService.deleteLesson(10, teacherUser)
            ).rejects.toThrow(ConflictError);
            expect(mockCourseRepository.countLessonProgress).toHaveBeenCalledWith(10, {
                transaction: mockTransaction
            });
            expect(mockCourseRepository.deleteLesson).not.toHaveBeenCalled();
            expect(mockCourseRepository.updateLessonPosition).not.toHaveBeenCalled();
        });

        it("lève NotFoundError si la leçon a été supprimée concurremment avant l'acquisition des verrous", async () => {
            const l1 = createTrackedLesson(10, "u-10", 1);
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });

            mockCourseRepository.findLessonById.mockResolvedValue(l1);
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([]);

            await expect(
                courseService.deleteLesson(10, teacherUser)
            ).rejects.toThrow(NotFoundError);
            expect(mockCourseRepository.deleteLesson).not.toHaveBeenCalled();
        });

        it("supprime la leçon d'un cours DRAFT sans inscription ni progression dans l'ordre Course -> Module -> Lessons et renormalise 1..N", async () => {
            const l1 = createTrackedLesson(10, "u-10", 1);
            const l2 = createTrackedLesson(20, les2Uuid, 2);
            const l3 = createTrackedLesson(30, "u-30", 3);
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });

            mockCourseRepository.findLessonById.mockResolvedValue(l2);
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.countEnrollments.mockResolvedValue(0);
            mockCourseRepository.countLessonProgress.mockResolvedValue(0);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([l1, l2, l3]);
            mockCourseRepository.deleteLesson.mockResolvedValue(undefined);
            mockCourseRepository.updateLessonPosition.mockImplementation(
                async (les, pos) => {
                    les.attrs.position = pos;
                    return les;
                }
            );

            await courseService.deleteLesson(les2Uuid, teacherUser);

            expect(mockCourseRepository.findLessonById).toHaveBeenCalledWith(les2Uuid);
            expect(mockCourseRepository.findCourseForLock).toHaveBeenCalledWith(1, {
                transaction: mockTransaction
            });
            expect(mockCourseRepository.findModuleForLock).toHaveBeenCalledWith(101, {
                transaction: mockTransaction
            });
            expect(mockCourseRepository.findLessonsByModuleId).toHaveBeenCalledWith(101, {
                transaction: mockTransaction,
                lock: mockTransaction.LOCK.UPDATE
            });
            expect(mockCourseRepository.deleteLesson).toHaveBeenCalledWith(l2, {
                transaction: mockTransaction
            });
            expect(l1.attrs.id).toBe(10);
            expect(l1.attrs.uuid).toBe("u-10");
            expect(l3.attrs.id).toBe(30);
            expect(l3.attrs.uuid).toBe("u-30");
            expect(l1.attrs.position).toBe(1);
            expect(l3.attrs.position).toBe(2);
        });

        it("autorise ADMIN à supprimer une leçon sur un cours PUBLISHED sans inscription ni progression", async () => {
            const l1 = createTrackedLesson(10, "u-10", 1);
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "PUBLISHED" });

            mockCourseRepository.findLessonById.mockResolvedValue(l1);
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.countEnrollments.mockResolvedValue(0);
            mockCourseRepository.countLessonProgress.mockResolvedValue(0);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([l1]);
            mockCourseRepository.deleteLesson.mockResolvedValue(undefined);

            await courseService.deleteLesson(10, adminUser);

            expect(mockCourseRepository.deleteLesson).toHaveBeenCalledWith(l1, {
                transaction: mockTransaction
            });
            expect(mockCourseRepository.updateLessonPosition).not.toHaveBeenCalled();
        });

        it("propage l'erreur pour rollback complet si une mise à jour de position échoue après suppression", async () => {
            const l1 = createTrackedLesson(10, "u-10", 1);
            const l2 = createTrackedLesson(20, les2Uuid, 2);
            const moduleItem = createMockModule({ id: 101, courseId: 1 });
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });

            mockCourseRepository.findLessonById.mockResolvedValue(l1);
            mockCourseRepository.findModuleById.mockResolvedValue(moduleItem);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModuleForLock.mockResolvedValue(moduleItem);
            mockCourseRepository.countEnrollments.mockResolvedValue(0);
            mockCourseRepository.countLessonProgress.mockResolvedValue(0);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([l1, l2]);
            mockCourseRepository.deleteLesson.mockResolvedValue(undefined);
            mockCourseRepository.updateLessonPosition.mockRejectedValueOnce(
                new Error("DB position rollback error")
            );

            await expect(
                courseService.deleteLesson(10, teacherUser)
            ).rejects.toThrow("DB position rollback error");
            expect(sequelizeTransaction).toHaveBeenCalledTimes(1);
        });
    });

    describe("deleteModule", () => {
        const mod2Uuid = "770e8400-e29b-41d4-a716-446655440000";

        function createTrackedModule(id: number, uuid: string, position: number, courseId = 1) {
            const attrs: Record<string, unknown> = { id, uuid, courseId, position };
            return {
                attrs,
                get: vi.fn((key: string) => attrs[key])
            };
        }

        function createTrackedLesson(id: number, moduleId: number, position: number) {
            const attrs: Record<string, unknown> = { id, moduleId, position };
            return {
                attrs,
                get: vi.fn((key: string) => attrs[key])
            };
        }

        beforeEach(() => {
            mockCourseRepository.updateModulePosition.mockImplementation(
                async (mod: { attrs: Record<string, unknown> }, pos: number) => {
                    mod.attrs.position = pos;
                    return mod;
                }
            );
        });

        it("rejette 404 si le module est introuvable initialement", async () => {
            mockCourseRepository.findModuleById.mockResolvedValue(null);

            await expect(
                courseService.deleteModule(999, teacherUser)
            ).rejects.toThrow(NotFoundError);
            expect(sequelizeTransaction).not.toHaveBeenCalled();
        });

        it("rejette 404 si le module disparaît avant l'acquisition du verrou", async () => {
            const m1 = createTrackedModule(101, "m-101", 1);
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });

            mockCourseRepository.findModuleById.mockResolvedValue(m1);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([]);

            await expect(
                courseService.deleteModule(101, teacherUser)
            ).rejects.toThrow(NotFoundError);
            expect(mockCourseRepository.deleteModule).not.toHaveBeenCalled();
        });

        it("rejette 403 si TEACHER n'est pas propriétaire du cours ou si LEARNER", async () => {
            const m1 = createTrackedModule(101, "m-101", 1);
            const course = createMockCourse({ id: 1, teacherId: 99, status: "DRAFT" });

            mockCourseRepository.findModuleById.mockResolvedValue(m1);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);

            await expect(
                courseService.deleteModule(101, teacherUser)
            ).rejects.toThrow(ForbiddenError);

            await expect(
                courseService.deleteModule(101, learnerUser)
            ).rejects.toThrow(ForbiddenError);
        });

        it("rejette 400 si le cours parent est ARCHIVED (y compris pour ADMIN)", async () => {
            const m1 = createTrackedModule(101, "m-101", 1);
            const course = createMockCourse({ id: 1, teacherId: 10, status: "ARCHIVED" });

            mockCourseRepository.findModuleById.mockResolvedValue(m1);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);

            await expect(
                courseService.deleteModule(101, teacherUser)
            ).rejects.toThrow(BadRequestError);

            await expect(
                courseService.deleteModule(101, adminUser)
            ).rejects.toThrow(BadRequestError);
            expect(mockCourseRepository.deleteModule).not.toHaveBeenCalled();
        });

        it("rejette 409 si le cours possède au moins une inscription (y compris pour ADMIN)", async () => {
            const m1 = createTrackedModule(101, "m-101", 1);
            const course = createMockCourse({ id: 1, teacherId: 10, status: "PUBLISHED" });

            mockCourseRepository.findModuleById.mockResolvedValue(m1);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([m1]);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([]);
            mockCourseRepository.countEnrollments.mockResolvedValue(1);

            await expect(
                courseService.deleteModule(101, adminUser)
            ).rejects.toThrow(ConflictError);
            expect(mockCourseRepository.deleteModule).not.toHaveBeenCalled();
        });

        it("rejette 409 si une leçon du module possède une progression (isCompleted true ou false)", async () => {
            const m1 = createTrackedModule(101, "m-101", 1);
            const l1 = createTrackedLesson(10, 101, 1);
            const l2 = createTrackedLesson(11, 101, 2);
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });

            mockCourseRepository.findModuleById.mockResolvedValue(m1);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([m1]);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([l1, l2]);
            mockCourseRepository.countEnrollments.mockResolvedValue(0);
            mockCourseRepository.countLessonProgressByLessonIds.mockResolvedValue(1);

            await expect(
                courseService.deleteModule(101, teacherUser)
            ).rejects.toThrow(ConflictError);
            expect(
                mockCourseRepository.countLessonProgressByLessonIds
            ).toHaveBeenCalledWith([10, 11], { transaction: mockTransaction });
            expect(mockCourseRepository.deleteModule).not.toHaveBeenCalled();
        });

        it("supprime un module vide sur un cours DRAFT et renormalise les modules restants (1..N) en conservant leurs IDs", async () => {
            const m1 = createTrackedModule(101, "m-101", 1);
            const m2 = createTrackedModule(102, mod2Uuid, 2);
            const m3 = createTrackedModule(103, "m-103", 3);
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });

            mockCourseRepository.findModuleById.mockResolvedValue(m2);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([m1, m2, m3]);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([]);
            mockCourseRepository.countEnrollments.mockResolvedValue(0);
            mockCourseRepository.countLessonProgressByLessonIds.mockResolvedValue(0);
            mockCourseRepository.deleteModule.mockResolvedValue(undefined);

            await courseService.deleteModule(mod2Uuid, teacherUser);

            expect(mockCourseRepository.findCourseForLock).toHaveBeenCalledWith(1, {
                transaction: mockTransaction
            });
            expect(mockCourseRepository.findModulesByCourseId).toHaveBeenCalledWith(1, {
                transaction: mockTransaction,
                lock: mockTransaction.LOCK.UPDATE
            });
            expect(mockCourseRepository.findLessonsByModuleId).toHaveBeenCalledWith(102, {
                transaction: mockTransaction,
                lock: mockTransaction.LOCK.UPDATE
            });
            expect(mockCourseRepository.countLessonProgressByLessonIds).toHaveBeenCalledWith([], {
                transaction: mockTransaction
            });
            expect(mockCourseRepository.deleteModule).toHaveBeenCalledWith(m2, {
                transaction: mockTransaction
            });
            expect(m1.attrs.id).toBe(101);
            expect(m1.attrs.position).toBe(1);
            expect(m3.attrs.id).toBe(103);
            expect(m3.attrs.position).toBe(2);
            expect(mockCourseRepository.updateLessonPosition).not.toHaveBeenCalled();
        });

        it("autorise ADMIN à supprimer un module contenant plusieurs leçons sur un cours PUBLISHED sans inscription ni progression", async () => {
            const m1 = createTrackedModule(101, "m-101", 1);
            const l1 = createTrackedLesson(10, 101, 1);
            const l2 = createTrackedLesson(11, 101, 2);
            const course = createMockCourse({ id: 1, teacherId: 10, status: "PUBLISHED" });

            mockCourseRepository.findModuleById.mockResolvedValue(m1);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([m1]);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([l1, l2]);
            mockCourseRepository.countEnrollments.mockResolvedValue(0);
            mockCourseRepository.countLessonProgressByLessonIds.mockResolvedValue(0);
            mockCourseRepository.deleteModule.mockResolvedValue(undefined);

            await courseService.deleteModule(101, adminUser);

            expect(mockCourseRepository.countLessonProgressByLessonIds).toHaveBeenCalledWith(
                [10, 11],
                { transaction: mockTransaction }
            );
            expect(mockCourseRepository.deleteModule).toHaveBeenCalledWith(m1, {
                transaction: mockTransaction
            });
            expect(mockCourseRepository.updateModulePosition).not.toHaveBeenCalled();
        });

        it("propage l'erreur pour rollback complet si une mise à jour de position échoue après suppression", async () => {
            const m1 = createTrackedModule(101, "m-101", 1);
            const m2 = createTrackedModule(102, mod2Uuid, 2);
            const course = createMockCourse({ id: 1, teacherId: 10, status: "DRAFT" });

            mockCourseRepository.findModuleById.mockResolvedValue(m1);
            mockCourseRepository.findCourseForLock.mockResolvedValue(course);
            mockCourseRepository.findModulesByCourseId.mockResolvedValue([m1, m2]);
            mockCourseRepository.findLessonsByModuleId.mockResolvedValue([]);
            mockCourseRepository.countEnrollments.mockResolvedValue(0);
            mockCourseRepository.countLessonProgressByLessonIds.mockResolvedValue(0);
            mockCourseRepository.deleteModule.mockResolvedValue(undefined);
            mockCourseRepository.updateModulePosition.mockRejectedValueOnce(
                new Error("DB module position rollback error")
            );

            await expect(
                courseService.deleteModule(101, teacherUser)
            ).rejects.toThrow("DB module position rollback error");
            expect(sequelizeTransaction).toHaveBeenCalledTimes(1);
        });
    });

    describe("listCourses — catalogue avancé (pagination, filtres, tri, rôles)", () => {
        it("conserve le format tableau historique sans pagination", async () => {
            const rows = [{ id: 1, title: "Cours A" }];
            mockCourseRepository.findAll.mockResolvedValue(rows);

            const result = await courseService.listCourses(null);

            expect(result).toEqual(rows);
            expect(mockCourseRepository.findAll).toHaveBeenCalledWith({
                status: "PUBLISHED"
            });
        });

        it("retourne data et pagination avec total et totalPages", async () => {
            mockCourseRepository.findAllPaginated.mockResolvedValue({
                rows: [{ id: 1 }, { id: 2 }],
                count: 25,
                page: 2,
                limit: 10,
                totalPages: 3
            });

            const result = await courseService.listCourses(
                learnerUser,
                { page: 2, limit: 10 }
            );

            expect(result).toEqual({
                data: [{ id: 1 }, { id: 2 }],
                pagination: {
                    page: 2,
                    limit: 10,
                    total: 25,
                    totalPages: 3
                }
            });
            expect(mockCourseRepository.findAllPaginated).toHaveBeenCalledWith(
                { status: "PUBLISHED" },
                { page: 2, limit: 10 }
            );
        });

        it("filtre par catégorie et niveau tout en respectant la visibilité TEACHER", async () => {
            mockCourseRepository.findAllPaginated.mockResolvedValue({
                rows: [],
                count: 0,
                page: 1,
                limit: 10,
                totalPages: 0
            });

            await courseService.listCourses(
                teacherUser,
                { page: 1, limit: 10 },
                { category: "Dev", level: "intermediare", search: "node", sort: "title" }
            );

            const callArgs = mockCourseRepository.findAllPaginated.mock.calls[0];
            expect(callArgs?.[1]).toEqual({ page: 1, limit: 10 });
            expect(callArgs?.[2]).toBe("title");
            const andConditions = (callArgs?.[0] as Record<symbol, unknown[]>)?.[
                Op.and
            ];
            expect(andConditions).toBeDefined();
            expect(andConditions).toHaveLength(4);
            expect(andConditions?.[0]).toEqual({
                [Op.or]: [{ status: "PUBLISHED" }, { teacherId: 10 }]
            });
            expect(andConditions?.[1]).toEqual({ category: "Dev" });
            expect(andConditions?.[2]).toEqual({ level: "intermediare" });
            expect(andConditions?.[3]).toEqual({
                [Op.or]: [
                    { title: { [Op.like]: "%node%" } },
                    { description: { [Op.like]: "%node%" } },
                    { summary: { [Op.like]: "%node%" } }
                ]
            });
        });

        it("transmet les trois modes de tri (recent, oldest, title) et laisse ADMIN voir tous les statuts", async () => {
            mockCourseRepository.findAll.mockResolvedValue([]);

            await courseService.listCourses(adminUser, undefined, { sort: "recent" });
            expect(mockCourseRepository.findAll).toHaveBeenLastCalledWith(undefined, "recent");

            await courseService.listCourses(adminUser, undefined, { sort: "oldest" });
            expect(mockCourseRepository.findAll).toHaveBeenLastCalledWith(undefined, "oldest");

            await courseService.listCourses(adminUser, undefined, { sort: "title" });
            expect(mockCourseRepository.findAll).toHaveBeenLastCalledWith(undefined, "title");
        });

        it("createCourse et updateCourse prennent en charge summary et level", async () => {
            const created = createMockCourse({ summary: "Résumé", level: "starter" });
            mockCourseRepository.create.mockResolvedValue(created);

            await courseService.createCourse(
                {
                    title: "TS",
                    description: "Desc",
                    summary: "Résumé",
                    category: "Dev",
                    level: "starter"
                },
                teacherUser
            );
            expect(mockCourseRepository.create).toHaveBeenCalledWith({
                teacherId: 10,
                title: "TS",
                description: "Desc",
                status: "DRAFT",
                category: "Dev",
                summary: "Résumé",
                level: "starter"
            });

            mockCourseRepository.findById.mockResolvedValue(created);
            mockCourseRepository.update.mockResolvedValue(created);
            await courseService.updateCourse(
                1,
                { summary: "Nouveau résumé", level: "advanced" },
                teacherUser
            );
            expect(mockCourseRepository.update).toHaveBeenCalledWith(created, {
                summary: "Nouveau résumé",
                level: "advanced"
            });
        });
    });
});
