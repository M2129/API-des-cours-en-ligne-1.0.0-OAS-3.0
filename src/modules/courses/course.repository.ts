import { Op, type Order, type Transaction, type WhereOptions } from "sequelize";
import {
    Course,
    Enrollment,
    Lesson,
    LessonProgress,
    Module,
    User
} from "../../database/models.js";
import { isUuid } from "../../shared/uuid.js";

export type CourseStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type CourseCategory = "Dev" | "Data" | "other";
export type CourseLevel = "starter" | "intermediare" | "advanced";
export type CourseSort = "recent" | "oldest" | "title";

const COURSE_SORT_ORDER_MAP: Record<CourseSort, Order> = {
    recent: [
        ["createdAt", "DESC"],
        ["id", "DESC"]
    ],
    oldest: [
        ["createdAt", "ASC"],
        ["id", "ASC"]
    ],
    title: [
        ["title", "ASC"],
        ["id", "ASC"]
    ]
};

export type CreateCourseData = {
    teacherId: number;
    title: string;
    description?: string | null | undefined;
    summary?: string | null | undefined;
    status?: CourseStatus | undefined;
    category?: CourseCategory | undefined;
    level?: CourseLevel | undefined;
};

export type UpdateCourseData = {
    title?: string | undefined;
    description?: string | null | undefined;
    status?: CourseStatus | undefined;
    category?: CourseCategory | undefined;
    summary?: string | null | undefined;
    level?: CourseLevel | undefined;
};

export type CreateModuleData = {
    courseId: number;
    title: string;
    description?: string | null | undefined;
    position?: number | undefined;
};

export type UpdateModuleData = {
    title?: string | undefined;
    description?: string | null | undefined;
};

export type CreateLessonData = {
    moduleId: number;
    title: string;
    content: string;
    position?: number | undefined;
};

export type UpdateLessonData = {
    title?: string | undefined;
    content?: string | undefined;
};

export type TestCourseData = {
    teacherId: number;
    title: string;
    description?: string | null | undefined;
    status?: CourseStatus | undefined;
};

export type RepositoryQueryOptions = {
    transaction?: Transaction;
    lock?: any;
};

export class CourseRepository {
    create(data: CreateCourseData): ReturnType<typeof Course.create> {
        return Course.create({
            teacherId: data.teacherId,
            title: data.title,
            description: data.description ?? null,
            status: data.status ?? "DRAFT",
            category: data.category ?? "other",
            ...(data.summary !== undefined ? { summary: data.summary } : {}),
            ...(data.level !== undefined ? { level: data.level } : {})
        });
    }

    findById(
        id: number | string,
        options?: RepositoryQueryOptions
    ): ReturnType<typeof Course.findByPk> {
        const include = [
            {
                model: User,
                as: "teacher",
                attributes: ["id", "firstName", "lastName", "email"]
            },
            {
                model: Module,
                as: "modules",
                include: [
                    {
                        model: Lesson,
                        as: "lessons"
                    }
                ]
            }
        ];

        const order: any = [
            [{ model: Module, as: "modules" }, "position", "ASC"],
            [
                { model: Module, as: "modules" },
                { model: Lesson, as: "lessons" },
                "position",
                "ASC"
            ]
        ];

        const txOptions = {
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        };

        if (isUuid(id)) {
            return Course.findOne({
                where: { uuid: id },
                include,
                order,
                ...txOptions
            });
        }

        return Course.findByPk(id, {
            include,
            order,
            ...txOptions
        });
    }

    findCourseForLock(
        id: number | string,
        options: { transaction: Transaction }
    ): ReturnType<typeof Course.findByPk> {
        const queryOptions = {
            attributes: ["id", "uuid", "teacherId", "status"],
            transaction: options.transaction,
            lock: options.transaction.LOCK.UPDATE
        };

        if (isUuid(id)) {
            return Course.findOne({
                where: { uuid: id },
                ...queryOptions
            });
        }

        return Course.findByPk(id, queryOptions);
    }

    findByUuid(uuid: string): ReturnType<typeof Course.findOne> {
        const include = [
            {
                model: User,
                as: "teacher",
                attributes: ["id", "firstName", "lastName", "email"]
            },
            {
                model: Module,
                as: "modules",
                include: [
                    {
                        model: Lesson,
                        as: "lessons"
                    }
                ]
            }
        ];

        const order: any = [
            [{ model: Module, as: "modules" }, "position", "ASC"],
            [
                { model: Module, as: "modules" },
                { model: Lesson, as: "lessons" },
                "position",
                "ASC"
            ]
        ];

        return Course.findOne({
            where: { uuid },
            include,
            order
        });
    }

    findAll(
        where?: WhereOptions,
        sort: CourseSort = "recent"
    ): ReturnType<typeof Course.findAll> {
        return Course.findAll({
            ...(where !== undefined ? { where } : {}),
            include: [
                {
                    model: User,
                    as: "teacher",
                    attributes: ["id", "firstName", "lastName", "email"]
                }
            ],
            order: COURSE_SORT_ORDER_MAP[sort]
        });
    }

    async findAllPaginated(
        where: WhereOptions | undefined,
        { page, limit }: { page: number; limit: number },
        sort: CourseSort = "recent"
    ) {
        const offset = (page - 1) * limit;

        const { rows, count } = await Course.findAndCountAll({
            ...(where !== undefined ? { where } : {}),
            include: [
                {
                    model: User,
                    as: "teacher",
                    attributes: ["id", "firstName", "lastName", "email"]
                }
            ],
            order: COURSE_SORT_ORDER_MAP[sort],
            limit,
            offset
        });

        return {
            rows,
            count,
            page,
            limit,
            totalPages: Math.ceil(count / limit)
        };
    }

    async update(
        course: NonNullable<Awaited<ReturnType<typeof Course.findByPk>>>,
        data: UpdateCourseData
    ): Promise<typeof course> {
        return course.update(data);
    }

    async delete(
        course: NonNullable<Awaited<ReturnType<typeof Course.findByPk>>>
    ): Promise<void> {
        await course.destroy();
    }

    countEnrollments(
        courseId: number | string,
        options?: RepositoryQueryOptions
    ): Promise<number> {
        return Enrollment.count({
            where: { courseId },
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
    }

    countLessonProgress(
        lessonId: number,
        options?: RepositoryQueryOptions
    ): Promise<number> {
        return LessonProgress.count({
            where: { lessonId },
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
    }

    async countLessonProgressByLessonIds(
        lessonIds: number[],
        options?: RepositoryQueryOptions
    ): Promise<number> {
        if (lessonIds.length === 0) {
            return 0;
        }

        return LessonProgress.count({
            where: {
                lessonId: {
                    [Op.in]: lessonIds
                }
            },
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
    }

    countByTeacher(teacherId: number): Promise<number> {
        return Course.count({
            where: { teacherId }
        });
    }

    findModuleById(
        id: number | string,
        options?: RepositoryQueryOptions
    ): ReturnType<typeof Module.findByPk> {
        const include = [
            {
                model: Lesson,
                as: "lessons"
            }
        ];
        const order: any = [[{ model: Lesson, as: "lessons" }, "position", "ASC"]];
        const txOptions = {
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        };

        if (isUuid(id)) {
            return Module.findOne({
                where: { uuid: id },
                include,
                order,
                ...txOptions
            });
        }

        return Module.findByPk(id, {
            include,
            order,
            ...txOptions
        });
    }

    findModuleForLock(
        id: number | string,
        options: { transaction: Transaction }
    ): ReturnType<typeof Module.findByPk> {
        const queryOptions = {
            attributes: ["id", "uuid", "courseId"],
            transaction: options.transaction,
            lock: options.transaction.LOCK.UPDATE
        };

        if (isUuid(id)) {
            return Module.findOne({
                where: { uuid: id },
                ...queryOptions
            });
        }

        return Module.findByPk(id, queryOptions);
    }

    findModulesByCourseId(
        courseId: number,
        options?: RepositoryQueryOptions
    ): ReturnType<typeof Module.findAll> {
        return Module.findAll({
            where: { courseId },
            order: [
                ["position", "ASC"],
                ["id", "ASC"]
            ],
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    findModuleByUuid(uuid: string): ReturnType<typeof Module.findOne> {
        return Module.findOne({
            where: { uuid },
            include: [
                {
                    model: Lesson,
                    as: "lessons"
                }
            ],
            order: [[{ model: Lesson, as: "lessons" }, "position", "ASC"]]
        });
    }

    async getNextModulePosition(
        courseId: number,
        options?: RepositoryQueryOptions
    ): Promise<number> {
        const maxPos = await Module.max("position", {
            where: { courseId },
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
        const currentMax = typeof maxPos === "number" && !Number.isNaN(maxPos) ? maxPos : 0;
        return currentMax + 1;
    }

    async createModule(
        data: CreateModuleData,
        options?: RepositoryQueryOptions
    ): Promise<ReturnType<typeof Module.create>> {
        const position = data.position !== undefined
            ? data.position
            : await this.getNextModulePosition(data.courseId, options);

        const payload = {
            courseId: data.courseId,
            title: data.title,
            description: data.description ?? null,
            position
        };

        if (options?.transaction) {
            return Module.create(payload, { transaction: options.transaction });
        }

        return Module.create(payload);
    }

    async updateModule(
        moduleItem: NonNullable<Awaited<ReturnType<typeof Module.findByPk>>>,
        data: UpdateModuleData,
        options?: RepositoryQueryOptions
    ): Promise<typeof moduleItem> {
        if (options?.transaction) {
            return moduleItem.update(data, { transaction: options.transaction });
        }
        return moduleItem.update(data);
    }

    async updateModulePosition(
        moduleItem: NonNullable<Awaited<ReturnType<typeof Module.findByPk>>>,
        position: number,
        options?: RepositoryQueryOptions
    ): Promise<typeof moduleItem> {
        if (options?.transaction) {
            return moduleItem.update({ position }, { transaction: options.transaction });
        }
        return moduleItem.update({ position });
    }

    async deleteModule(
        moduleItem: NonNullable<Awaited<ReturnType<typeof Module.findByPk>>>,
        options?: RepositoryQueryOptions
    ): Promise<void> {
        if (options?.transaction) {
            await moduleItem.destroy({ transaction: options.transaction });
            return;
        }
        await moduleItem.destroy();
    }

    findLessonById(
        id: number | string,
        options?: RepositoryQueryOptions
    ): ReturnType<typeof Lesson.findByPk> {
        const txOptions = {
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        };
        if (isUuid(id)) {
            return Lesson.findOne({ where: { uuid: id }, ...txOptions });
        }
        return Lesson.findByPk(id, txOptions);
    }

    findLessonsByModuleId(
        moduleId: number,
        options?: RepositoryQueryOptions
    ): ReturnType<typeof Lesson.findAll> {
        return Lesson.findAll({
            where: { moduleId },
            order: [
                ["position", "ASC"],
                ["id", "ASC"]
            ],
            ...(options?.transaction ? { transaction: options.transaction } : {}),
            ...(options?.lock ? { lock: options.lock } : {})
        });
    }

    findLessonByUuid(uuid: string): ReturnType<typeof Lesson.findOne> {
        return Lesson.findOne({ where: { uuid } });
    }

    async getNextLessonPosition(
        moduleId: number,
        options?: RepositoryQueryOptions
    ): Promise<number> {
        const maxPos = await Lesson.max("position", {
            where: { moduleId },
            ...(options?.transaction ? { transaction: options.transaction } : {})
        });
        const currentMax = typeof maxPos === "number" && !Number.isNaN(maxPos) ? maxPos : 0;
        return currentMax + 1;
    }

    async createLesson(
        data: CreateLessonData,
        options?: RepositoryQueryOptions
    ): Promise<ReturnType<typeof Lesson.create>> {
        const position = data.position !== undefined
            ? data.position
            : await this.getNextLessonPosition(data.moduleId, options);

        const payload = {
            moduleId: data.moduleId,
            title: data.title,
            content: data.content,
            position
        };

        if (options?.transaction) {
            return Lesson.create(payload, { transaction: options.transaction });
        }

        return Lesson.create(payload);
    }

    async updateLesson(
        lessonItem: NonNullable<Awaited<ReturnType<typeof Lesson.findByPk>>>,
        data: UpdateLessonData,
        options?: RepositoryQueryOptions
    ): Promise<typeof lessonItem> {
        if (options?.transaction) {
            return lessonItem.update(data, { transaction: options.transaction });
        }
        return lessonItem.update(data);
    }

    async updateLessonPosition(
        lessonItem: NonNullable<Awaited<ReturnType<typeof Lesson.findByPk>>>,
        position: number,
        options?: RepositoryQueryOptions
    ): Promise<typeof lessonItem> {
        if (options?.transaction) {
            return lessonItem.update({ position }, { transaction: options.transaction });
        }
        return lessonItem.update({ position });
    }

    async deleteLesson(
        lessonItem: NonNullable<Awaited<ReturnType<typeof Lesson.findByPk>>>,
        options?: RepositoryQueryOptions
    ): Promise<void> {
        if (options?.transaction) {
            await lessonItem.destroy({ transaction: options.transaction });
            return;
        }
        await lessonItem.destroy();
    }
}
