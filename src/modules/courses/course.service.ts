import { Op, type WhereOptions } from "sequelize";
import { sequelize } from "../../database/sequelize.js";
import {
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError
} from "../../shared/errors.js";
import {
    CourseRepository,
    type CourseCategory,
    type CourseLevel,
    type CourseSort,
    type CourseStatus
} from "./course.repository.js";
import type {
    CreateCourseInput,
    CreateLessonInput,
    CreateModuleInput,
    PaginationInput,
    ReorderLessonsInput,
    ReorderModulesInput,
    UpdateCourseInput,
    UpdateLessonInput,
    UpdateModuleInput,
    UpdateTestCourseInput
} from "./course.schema.js";

export type UserRole = "ADMIN" | "TEACHER" | "LEARNER";

export type UserContext = {
    userId: number;
    role: UserRole;
};

export class CourseService {
    constructor(
        private readonly courseRepository = new CourseRepository()
    ) {}

    async createCourse(
        data: CreateCourseInput,
        user: UserContext
    ) {
        return this.courseRepository.create({
            teacherId: user.userId,
            title: data.title,
            description: data.description ?? null,
            status: "DRAFT",
            ...(data.category !== undefined ? { category: data.category } : {}),
            ...(data.summary !== undefined ? { summary: data.summary } : {}),
            ...(data.level !== undefined ? { level: data.level } : {})
        });
    }

    async listCourses(
        user?: UserContext | null,
        pagination?: PaginationInput,
        filters?: {
            search?: string | undefined;
            category?: CourseCategory | undefined;
            level?: CourseLevel | undefined;
            sort?: CourseSort | undefined;
        }
    ) {
        let where: WhereOptions | undefined;

        if (!user || user.role === "LEARNER") {
            where = { status: "PUBLISHED" };
        } else if (user.role === "TEACHER") {
            where = {
                [Op.or]: [
                    { status: "PUBLISHED" },
                    { teacherId: user.userId }
                ]
            };
        } else if (user.role === "ADMIN") {
            where = undefined;
        }

        const hasSearch = Boolean(filters?.search && filters.search.trim() !== "");
        if (filters?.category || filters?.level || hasSearch) {
            const conditions: WhereOptions[] = [];
            if (where !== undefined) {
                conditions.push(where);
            }
            if (filters?.category) {
                conditions.push({ category: filters.category });
            }
            if (filters?.level) {
                conditions.push({ level: filters.level });
            }
            if (hasSearch && filters?.search) {
                const term = `%${filters.search.trim()}%`;
                conditions.push({
                    [Op.or]: [
                        { title: { [Op.like]: term } },
                        { description: { [Op.like]: term } },
                        { summary: { [Op.like]: term } }
                    ]
                });
            }
            where = conditions.length === 1 ? conditions[0] : { [Op.and]: conditions };
        }

        if (pagination) {
            const { page, limit } = pagination;
            const result = filters?.sort
                ? await this.courseRepository.findAllPaginated(
                      where,
                      { page, limit },
                      filters.sort
                  )
                : await this.courseRepository.findAllPaginated(where, {
                      page,
                      limit
                  });

            return {
                data: result.rows,
                pagination: {
                    page: result.page,
                    limit: result.limit,
                    total: result.count,
                    totalPages: result.totalPages
                }
            };
        }

        return filters?.sort
            ? this.courseRepository.findAll(where, filters.sort)
            : this.courseRepository.findAll(where);
    }

    async getCourseById(
        courseId: number | string,
        user?: UserContext | null
    ) {
        const course = await this.courseRepository.findById(courseId);

        if (!course) {
            throw new NotFoundError("Cours introuvable");
        }

        const status = course.get("status") as CourseStatus;
        const teacherId = course.get("teacherId") as number;

        if (status !== "PUBLISHED") {
            const isOwner = user?.role === "TEACHER" && teacherId === user.userId;
            const isAdmin = user?.role === "ADMIN";

            if (!isOwner && !isAdmin) {
                throw new NotFoundError("Cours introuvable");
            }
        }

        return course;
    }

    private assertCourseNotArchived(course: { get(key: string): unknown }) {
        const status = course.get("status") as CourseStatus;

        if (status === "ARCHIVED") {
            throw new BadRequestError(
                "Un cours archivé ne peut plus être modifié"
            );
        }
    }

    private assertCourseEditableByUser(
        course: { get(key: string): unknown },
        user: UserContext
    ) {
        const teacherId = course.get("teacherId") as number;

        if (user.role !== "ADMIN" && teacherId !== user.userId) {
            throw new ForbiddenError(
                "Vous ne disposez pas de cette autorisation"
            );
        }

        this.assertCourseNotArchived(course);
    }

    async updateCourse(
        courseId: number | string,
        data: UpdateCourseInput,
        user: UserContext
    ) {
        const course = await this.courseRepository.findById(courseId);

        if (!course) {
            throw new NotFoundError("Cours introuvable");
        }

        const teacherId = course.get("teacherId") as number;

        if (user.role !== "ADMIN" && teacherId !== user.userId) {
            throw new ForbiddenError(
                "Vous ne disposez pas de cette autorisation"
            );
        }

        this.assertCourseNotArchived(course);

        return this.courseRepository.update(course, {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.summary !== undefined ? { summary: data.summary } : {}),
            ...(data.category !== undefined ? { category: data.category } : {}),
            ...(data.level !== undefined ? { level: data.level } : {})
        });
    }

    async updateTestCourse(
        courseUuid: string,
        data: UpdateTestCourseInput,
        user: UserContext
    ) {
        const course = await this.courseRepository.findByUuid(courseUuid);

        if (!course) {
            throw new NotFoundError("Cours introuvable");
        }

        const teacherId = course.get("teacherId") as number;

        if (user.role !== "ADMIN" && teacherId !== user.userId) {
            throw new ForbiddenError(
                "Vous ne disposez pas de cette autorisation"
            );
        }

        return this.courseRepository.update(course, {
            status: "DRAFT",
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.summary !== undefined ? { summary: data.summary } : {}),
            ...(data.level !== undefined ? { level: data.level } : {})
        });
    }

    async deleteCourse(
        courseId: number | string,
        user: UserContext
    ): Promise<void> {
        const course = await this.courseRepository.findById(courseId);

        if (!course) {
            throw new NotFoundError("Cours introuvable");
        }

        const teacherId = course.get("teacherId") as number;

        if (user.role !== "ADMIN" && teacherId !== user.userId) {
            throw new ForbiddenError(
                "Vous ne disposez pas de cette autorisation"
            );
        }

        const status = course.get("status") as CourseStatus;

        if (status !== "DRAFT") {
            throw new BadRequestError(
                "Seul un cours au statut brouillon peut être supprimé"
            );
        }

        const internalCourseId = course.get("id") as number;
        const enrollmentsCount = await this.courseRepository.countEnrollments(internalCourseId);

        if (enrollmentsCount > 0) {
            throw new ConflictError(
                "Impossible de supprimer un cours contenant des inscriptions"
            );
        }

        await this.courseRepository.delete(course);
    }

    async publishCourse(
        courseId: number | string,
        user: UserContext
    ) {
        const course = await this.courseRepository.findById(courseId);

        if (!course) {
            throw new NotFoundError("Cours introuvable");
        }

        const teacherId = course.get("teacherId") as number;

        if (user.role !== "ADMIN" && teacherId !== user.userId) {
            throw new ForbiddenError(
                "Vous ne disposez pas de cette autorisation"
            );
        }

        const status = course.get("status") as CourseStatus;

        if (status === "PUBLISHED") {
            throw new ConflictError("Ce cours est déjà publié");
        }

        if (status === "ARCHIVED") {
            throw new BadRequestError(
                "Un cours archivé ne peut pas être publié directement"
            );
        }

        const rawModules = course.get("modules") as
            | Array<{ get?: (key: string) => unknown; lessons?: unknown[] }>
            | undefined;
        const modules = Array.isArray(rawModules) ? rawModules : [];

        if (modules.length === 0) {
            throw new BadRequestError(
                "Ajoutez au moins un module avant de publier ce cours."
            );
        }

        const hasLesson = modules.some((mod) => {
            const rawLessons =
                typeof mod.get === "function" ? mod.get("lessons") : mod.lessons;
            return Array.isArray(rawLessons) && rawLessons.length > 0;
        });

        if (!hasLesson) {
            throw new BadRequestError(
                "Ajoutez au moins une leçon à un module avant de publier ce cours."
            );
        }

        return this.courseRepository.update(course, {
            status: "PUBLISHED"
        });
    }

    private resolveOrderedChildren<T extends { get(key: string): unknown }>(
        existing: T[],
        inputIds: (number | string)[],
        label: "module" | "leçon"
    ): T[] {
        const byId = new Map<number, T>();
        const byUuid = new Map<string, T>();

        for (const item of existing) {
            const id = item.get("id") as number;
            const uuid = item.get("uuid") as string | undefined;
            byId.set(id, item);
            if (uuid) {
                byUuid.set(uuid, item);
            }
        }

        const seenInternalIds = new Set<number>();
        const ordered: T[] = [];

        for (const rawId of inputIds) {
            const matched =
                typeof rawId === "number" ? byId.get(rawId) : byUuid.get(rawId);

            if (!matched) {
                throw new BadRequestError(
                    `Identifiant de ${label} invalide ou n'appartenant pas au parent`
                );
            }

            const internalId = matched.get("id") as number;

            if (seenInternalIds.has(internalId)) {
                throw new BadRequestError(
                    `Doublon détecté dans la liste des ${label}s`
                );
            }

            seenInternalIds.add(internalId);
            ordered.push(matched);
        }

        if (seenInternalIds.size !== existing.length) {
            throw new BadRequestError(
                `La liste des ${label}s doit contenir exactement tous les éléments du parent`
            );
        }

        return ordered;
    }

    private async prepareInsertionPositions<T extends { get(key: string): unknown }>(
        existing: T[],
        requestedPosition: number | undefined,
        updatePosition: (item: T, position: number) => Promise<unknown>
    ): Promise<number> {
        const sorted = [...existing].sort((a, b) => {
            const posDiff =
                Number(a.get("position") ?? 0) - Number(b.get("position") ?? 0);
            if (posDiff !== 0) return posDiff;
            return Number(a.get("id") ?? 0) - Number(b.get("id") ?? 0);
        });

        const count = sorted.length;
        const maxAllowed = count + 1;

        if (requestedPosition !== undefined) {
            if (requestedPosition < 1 || requestedPosition > maxAllowed) {
                throw new BadRequestError(
                    `La position doit être comprise entre 1 et ${maxAllowed}`
                );
            }
        }

        const targetPosition = requestedPosition ?? maxAllowed;

        if (count > 0) {
            const maxPos = sorted.reduce(
                (max, item) => Math.max(max, Number(item.get("position") ?? 0)),
                0
            );
            const tempOffset = Math.max(maxPos, maxAllowed) + 1000;

            for (let i = 0; i < count; i++) {
                await updatePosition(sorted[i]!, tempOffset + i + 1);
            }

            for (let i = 0; i < count; i++) {
                const finalPosition = i + 1 < targetPosition ? i + 1 : i + 2;
                await updatePosition(sorted[i]!, finalPosition);
            }
        }

        return targetPosition;
    }

    async addModule(
        courseId: number | string,
        data: CreateModuleInput,
        user: UserContext
    ) {
        return sequelize.transaction(async (transaction) => {
            const course = await this.courseRepository.findCourseForLock(
                courseId,
                { transaction }
            );

            if (!course) {
                throw new NotFoundError("Cours introuvable");
            }

            this.assertCourseEditableByUser(course, user);

            const internalCourseId = course.get("id") as number;
            const existingModules =
                await this.courseRepository.findModulesByCourseId(
                    internalCourseId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            const targetPosition = await this.prepareInsertionPositions(
                existingModules,
                data.position,
                (mod, pos) =>
                    this.courseRepository.updateModulePosition(mod, pos, {
                        transaction
                    })
            );

            return this.courseRepository.createModule(
                {
                    courseId: internalCourseId,
                    title: data.title,
                    ...(data.description !== undefined
                        ? { description: data.description }
                        : {}),
                    position: targetPosition
                },
                { transaction }
            );
        });
    }

    async addLesson(
        moduleId: number | string,
        data: CreateLessonInput,
        user: UserContext
    ) {
        return sequelize.transaction(async (transaction) => {
            const moduleItem = await this.courseRepository.findModuleForLock(
                moduleId,
                { transaction }
            );

            if (!moduleItem) {
                throw new NotFoundError("Module introuvable");
            }

            const courseId = moduleItem.get("courseId") as number;
            const course = await this.courseRepository.findById(courseId, {
                transaction
            });

            if (!course) {
                throw new NotFoundError("Cours parent introuvable");
            }

            this.assertCourseEditableByUser(course, user);

            const internalModuleId = moduleItem.get("id") as number;
            const existingLessons =
                await this.courseRepository.findLessonsByModuleId(
                    internalModuleId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            const targetPosition = await this.prepareInsertionPositions(
                existingLessons,
                data.position,
                (lesson, pos) =>
                    this.courseRepository.updateLessonPosition(lesson, pos, {
                        transaction
                    })
            );

            return this.courseRepository.createLesson(
                {
                    moduleId: internalModuleId,
                    title: data.title,
                    content: data.content,
                    position: targetPosition
                },
                { transaction }
            );
        });
    }

    async reorderModules(
        courseId: number | string,
        data: ReorderModulesInput,
        user: UserContext
    ) {
        return sequelize.transaction(async (transaction) => {
            const course = await this.courseRepository.findCourseForLock(
                courseId,
                { transaction }
            );

            if (!course) {
                throw new NotFoundError("Cours introuvable");
            }

            this.assertCourseEditableByUser(course, user);

            const internalCourseId = course.get("id") as number;
            const existingModules =
                await this.courseRepository.findModulesByCourseId(
                    internalCourseId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            const orderedModules = this.resolveOrderedChildren(
                existingModules,
                data.moduleIds,
                "module"
            );

            const maxPos = existingModules.reduce(
                (max, item) => Math.max(max, Number(item.get("position") ?? 0)),
                0
            );
            const tempOffset = Math.max(maxPos, orderedModules.length) + 1000;

            for (let i = 0; i < orderedModules.length; i++) {
                await this.courseRepository.updateModulePosition(
                    orderedModules[i]!,
                    tempOffset + i + 1,
                    { transaction }
                );
            }

            for (let i = 0; i < orderedModules.length; i++) {
                await this.courseRepository.updateModulePosition(
                    orderedModules[i]!,
                    i + 1,
                    { transaction }
                );
            }

            return this.courseRepository.findModulesByCourseId(
                internalCourseId,
                { transaction }
            );
        });
    }

    async reorderLessons(
        moduleId: number | string,
        data: ReorderLessonsInput,
        user: UserContext
    ) {
        return sequelize.transaction(async (transaction) => {
            const moduleItem = await this.courseRepository.findModuleForLock(
                moduleId,
                { transaction }
            );

            if (!moduleItem) {
                throw new NotFoundError("Module introuvable");
            }

            const courseId = moduleItem.get("courseId") as number;
            const course = await this.courseRepository.findById(courseId, {
                transaction
            });

            if (!course) {
                throw new NotFoundError("Cours parent introuvable");
            }

            this.assertCourseEditableByUser(course, user);

            const internalModuleId = moduleItem.get("id") as number;
            const existingLessons =
                await this.courseRepository.findLessonsByModuleId(
                    internalModuleId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            const orderedLessons = this.resolveOrderedChildren(
                existingLessons,
                data.lessonIds,
                "leçon"
            );

            const maxPos = existingLessons.reduce(
                (max, item) => Math.max(max, Number(item.get("position") ?? 0)),
                0
            );
            const tempOffset = Math.max(maxPos, orderedLessons.length) + 1000;

            for (let i = 0; i < orderedLessons.length; i++) {
                await this.courseRepository.updateLessonPosition(
                    orderedLessons[i]!,
                    tempOffset + i + 1,
                    { transaction }
                );
            }

            for (let i = 0; i < orderedLessons.length; i++) {
                await this.courseRepository.updateLessonPosition(
                    orderedLessons[i]!,
                    i + 1,
                    { transaction }
                );
            }

            return this.courseRepository.findLessonsByModuleId(
                internalModuleId,
                { transaction }
            );
        });
    }

    async updateModule(
        moduleId: number | string,
        data: UpdateModuleInput,
        user: UserContext
    ) {
        const moduleItem = await this.courseRepository.findModuleById(moduleId);

        if (!moduleItem) {
            throw new NotFoundError("Module introuvable");
        }

        const courseId = moduleItem.get("courseId") as number;
        const course = await this.courseRepository.findById(courseId);

        if (!course) {
            throw new NotFoundError("Cours parent introuvable");
        }

        this.assertCourseEditableByUser(course, user);

        return this.courseRepository.updateModule(moduleItem, {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.description !== undefined ? { description: data.description } : {})
        });
    }

    async updateLesson(
        lessonId: number | string,
        data: UpdateLessonInput,
        user: UserContext
    ) {
        const lessonItem = await this.courseRepository.findLessonById(lessonId);

        if (!lessonItem) {
            throw new NotFoundError("Leçon introuvable");
        }

        const moduleId = lessonItem.get("moduleId") as number;
        const moduleItem = await this.courseRepository.findModuleById(moduleId);

        if (!moduleItem) {
            throw new NotFoundError("Module parent introuvable");
        }

        const courseId = moduleItem.get("courseId") as number;
        const course = await this.courseRepository.findById(courseId);

        if (!course) {
            throw new NotFoundError("Cours parent introuvable");
        }

        this.assertCourseEditableByUser(course, user);

        return this.courseRepository.updateLesson(lessonItem, {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.content !== undefined ? { content: data.content } : {})
        });
    }

    async deleteLesson(
        lessonId: number | string,
        user: UserContext
    ): Promise<void> {
        const lessonLookup =
            await this.courseRepository.findLessonById(lessonId);

        if (!lessonLookup) {
            throw new NotFoundError("Leçon introuvable");
        }

        const lookupModuleId = lessonLookup.get("moduleId") as number;
        const moduleLookup =
            await this.courseRepository.findModuleById(lookupModuleId);

        if (!moduleLookup) {
            throw new NotFoundError("Module parent introuvable");
        }

        const targetLessonId = lessonLookup.get("id") as number;
        const targetModuleId = moduleLookup.get("id") as number;
        const targetCourseId = moduleLookup.get("courseId") as number;

        return sequelize.transaction(async (transaction) => {
            const course = await this.courseRepository.findCourseForLock(
                targetCourseId,
                { transaction }
            );

            if (!course) {
                throw new NotFoundError("Cours parent introuvable");
            }

            this.assertCourseEditableByUser(course, user);

            const moduleItem = await this.courseRepository.findModuleForLock(
                targetModuleId,
                { transaction }
            );

            if (!moduleItem) {
                throw new NotFoundError("Module parent introuvable");
            }

            const existingLessons =
                await this.courseRepository.findLessonsByModuleId(
                    targetModuleId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            const lessonItem = existingLessons.find(
                (l) => (l.get("id") as number) === targetLessonId
            );

            if (!lessonItem) {
                throw new NotFoundError("Leçon introuvable");
            }

            const enrollmentsCount =
                await this.courseRepository.countEnrollments(targetCourseId, {
                    transaction
                });

            if (enrollmentsCount > 0) {
                throw new ConflictError(
                    "Impossible de supprimer une leçon d'un cours contenant des inscriptions"
                );
            }

            const progressCount =
                await this.courseRepository.countLessonProgress(
                    targetLessonId,
                    { transaction }
                );

            if (progressCount > 0) {
                throw new ConflictError(
                    "Impossible de supprimer une leçon possédant des données de progression"
                );
            }

            await this.courseRepository.deleteLesson(lessonItem, {
                transaction
            });

            await this.renormalizeRemainingPositions(
                existingLessons,
                targetLessonId,
                (lesson, position) =>
                    this.courseRepository.updateLessonPosition(lesson, position, {
                        transaction
                    })
            );
        });
    }

    private async renormalizeRemainingPositions<
        T extends { get(key: string): unknown }
    >(
        existing: T[],
        deletedId: number,
        updatePosition: (item: T, position: number) => Promise<unknown>
    ): Promise<void> {
        const remaining = existing
            .filter((item) => (item.get("id") as number) !== deletedId)
            .sort((a, b) => {
                const posDiff =
                    Number(a.get("position") ?? 0) -
                    Number(b.get("position") ?? 0);
                if (posDiff !== 0) return posDiff;
                return Number(a.get("id") ?? 0) - Number(b.get("id") ?? 0);
            });

        if (remaining.length === 0) {
            return;
        }

        const maxPos = remaining.reduce(
            (max, item) => Math.max(max, Number(item.get("position") ?? 0)),
            0
        );
        const tempOffset = Math.max(maxPos, remaining.length) + 1000;

        for (let i = 0; i < remaining.length; i++) {
            await updatePosition(remaining[i]!, tempOffset + i + 1);
        }

        for (let i = 0; i < remaining.length; i++) {
            await updatePosition(remaining[i]!, i + 1);
        }
    }

    async deleteModule(
        moduleId: number | string,
        user: UserContext
    ): Promise<void> {
        const moduleLookup =
            await this.courseRepository.findModuleById(moduleId);

        if (!moduleLookup) {
            throw new NotFoundError("Module introuvable");
        }

        const targetModuleId = moduleLookup.get("id") as number;
        const targetCourseId = moduleLookup.get("courseId") as number;

        return sequelize.transaction(async (transaction) => {
            const course = await this.courseRepository.findCourseForLock(
                targetCourseId,
                { transaction }
            );

            if (!course) {
                throw new NotFoundError("Cours parent introuvable");
            }

            this.assertCourseEditableByUser(course, user);

            const existingModules =
                await this.courseRepository.findModulesByCourseId(
                    targetCourseId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            const moduleItem = existingModules.find(
                (m) => (m.get("id") as number) === targetModuleId
            );

            if (!moduleItem) {
                throw new NotFoundError("Module introuvable");
            }

            const moduleLessons =
                await this.courseRepository.findLessonsByModuleId(
                    targetModuleId,
                    { transaction, lock: transaction.LOCK.UPDATE }
                );

            const enrollmentsCount =
                await this.courseRepository.countEnrollments(targetCourseId, {
                    transaction
                });

            if (enrollmentsCount > 0) {
                throw new ConflictError(
                    "Impossible de supprimer un module d'un cours contenant des inscriptions"
                );
            }

            const lessonIds = moduleLessons.map(
                (lesson) => lesson.get("id") as number
            );
            const progressCount =
                await this.courseRepository.countLessonProgressByLessonIds(
                    lessonIds,
                    { transaction }
                );

            if (progressCount > 0) {
                throw new ConflictError(
                    "Impossible de supprimer un module dont une leçon possède des données de progression"
                );
            }

            await this.courseRepository.deleteModule(moduleItem, {
                transaction
            });

            await this.renormalizeRemainingPositions(
                existingModules,
                targetModuleId,
                (mod, position) =>
                    this.courseRepository.updateModulePosition(mod, position, {
                        transaction
                    })
            );
        });
    }
}
