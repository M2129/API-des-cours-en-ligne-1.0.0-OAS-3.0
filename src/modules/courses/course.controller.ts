import type { Request, Response } from "express";
import { asyncHandler } from "../../shared/async-handler.js";
import { sendSuccess } from "../../shared/api-response.js";
import { isUuid } from "../../shared/uuid.js";
import { CourseService } from "./course.service.js";
import {
    courseLevelSchema,
    courseSortSchema,
    createCourseSchema,
    reorderLessonsSchema,
    reorderModulesSchema,
    resolveCategory,
    updateLessonSchema,
    updateModuleSchema,
    type CreateLessonInput,
    type CreateModuleInput,
    type ListCoursesQueryInput,
    type UpdateCourseInput,
    type UpdateTestCourseInput
} from "./course.schema.js";

function extractId(req: Request, key = "id"): number | string {
    const validated = (req.validated?.params as Record<string, unknown> | undefined)?.[key];
    const raw = (validated ?? req.params[key]) as number | string;
    if (typeof raw === "string" && !isUuid(raw) && /^[1-9]\d*$/.test(raw)) {
        return Number(raw);
    }
    return raw;
}

export class CourseController {
    constructor(
        private readonly courseService = new CourseService()
    ) {}

    listCourses = asyncHandler(async (req: Request, res: Response) => {
        const validatedQuery = req.validated?.query as
            | Partial<ListCoursesQueryInput>
            | undefined;

        const hasPage = req.query?.page !== undefined;
        const hasLimit = req.query?.limit !== undefined;
        const page = hasPage
            ? (validatedQuery?.page ?? Number(req.query.page))
            : undefined;
        const limit = hasLimit
            ? (validatedQuery?.limit ?? Number(req.query.limit))
            : undefined;

        const rawSearch =
            validatedQuery?.search ??
            validatedQuery?.q ??
            req.query?.search ??
            req.query?.q;
        const search =
            typeof rawSearch === "string" && rawSearch.trim() !== ""
                ? rawSearch
                : undefined;
        const category =
            validatedQuery?.category ?? resolveCategory(req.query?.category);
        const level =
            validatedQuery?.level ??
            courseLevelSchema.optional().parse(req.query?.level);
        const sort =
            validatedQuery?.sort ??
            courseSortSchema.optional().parse(req.query?.sort);

        const filters =
            search !== undefined ||
            category !== undefined ||
            level !== undefined ||
            sort !== undefined
                ? {
                      ...(search !== undefined ? { search } : {}),
                      ...(category !== undefined ? { category } : {}),
                      ...(level !== undefined ? { level } : {}),
                      ...(sort !== undefined ? { sort } : {})
                  }
                : undefined;

        const pagination =
            page !== undefined || limit !== undefined
                ? { page: page ?? 1, limit: limit ?? 10 }
                : undefined;

        const result = pagination
            ? await this.courseService.listCourses(req.auth, pagination, filters)
            : filters
                ? await this.courseService.listCourses(req.auth, undefined, filters)
                : await this.courseService.listCourses(req.auth);

        return sendSuccess(res, result, 200);
    });

    createCourse = asyncHandler(async (req: Request, res: Response) => {
        const data = createCourseSchema.parse(req.validated?.body);
        const course = await this.courseService.createCourse(data, req.auth!);
        return sendSuccess(res, course, 201);
    });

    getCourseById = asyncHandler(async (req: Request, res: Response) => {
        const courseId = extractId(req, "id");
        const course = await this.courseService.getCourseById(courseId, req.auth);
        return sendSuccess(res, course, 200);
    });

    updateCourse = asyncHandler(async (req: Request, res: Response) => {
        const courseId = extractId(req, "id");
        const data = (req.validated?.body as UpdateCourseInput) ?? (req.body as UpdateCourseInput);
        const course = await this.courseService.updateCourse(courseId, data, req.auth!);
        return sendSuccess(res, course, 200);
    });

    deleteCourse = asyncHandler(async (req: Request, res: Response) => {
        const courseId = extractId(req, "id");
        await this.courseService.deleteCourse(courseId, req.auth!);
        return res.status(204).send();
    });

    publishCourse = asyncHandler(async (req: Request, res: Response) => {
        const courseId = extractId(req, "id");
        const course = await this.courseService.publishCourse(courseId, req.auth!);
        return sendSuccess(res, course, 200);
    });

    addModule = asyncHandler(async (req: Request, res: Response) => {
        const courseId = extractId(req, "id");
        const data = (req.validated?.body as CreateModuleInput) ?? (req.body as CreateModuleInput);
        const moduleItem = await this.courseService.addModule(courseId, data, req.auth!);
        return sendSuccess(res, moduleItem, 201);
    });

    addLesson = asyncHandler(async (req: Request, res: Response) => {
        const moduleId = extractId(req, "moduleId");
        const data = (req.validated?.body as CreateLessonInput) ?? (req.body as CreateLessonInput);
        const lesson = await this.courseService.addLesson(moduleId, data, req.auth!);
        return sendSuccess(res, lesson, 201);
    });

    updateModule = asyncHandler(async (req: Request, res: Response) => {
        const moduleId = extractId(req, "moduleId");
        const data = updateModuleSchema.parse(req.validated?.body);
        const moduleItem = await this.courseService.updateModule(moduleId, data, req.auth!);
        return sendSuccess(res, moduleItem, 200);
    });

    updateLesson = asyncHandler(async (req: Request, res: Response) => {
        const lessonId = extractId(req, "lessonId");
        const data = updateLessonSchema.parse(req.validated?.body);
        const lesson = await this.courseService.updateLesson(lessonId, data, req.auth!);
        return sendSuccess(res, lesson, 200);
    });

    reorderModules = asyncHandler(async (req: Request, res: Response) => {
        const courseId = extractId(req, "id");
        const data = reorderModulesSchema.parse(req.validated?.body);
        const modules = await this.courseService.reorderModules(courseId, data, req.auth!);
        return sendSuccess(res, modules, 200);
    });

    reorderLessons = asyncHandler(async (req: Request, res: Response) => {
        const moduleId = extractId(req, "moduleId");
        const data = reorderLessonsSchema.parse(req.validated?.body);
        const lessons = await this.courseService.reorderLessons(moduleId, data, req.auth!);
        return sendSuccess(res, lessons, 200);
    });

    deleteLesson = asyncHandler(async (req: Request, res: Response) => {
        const lessonId = extractId(req, "lessonId");
        await this.courseService.deleteLesson(lessonId, req.auth!);
        return res.status(204).send();
    });

    deleteModule = asyncHandler(async (req: Request, res: Response) => {
        const moduleId = extractId(req, "moduleId");
        await this.courseService.deleteModule(moduleId, req.auth!);
        return res.status(204).send();
    });

    updateTestCourse = asyncHandler(async (req: Request, res: Response) => {
        const validatedParams = req.validated?.params as Record<string, unknown> | undefined;
        const courseUuid = (validatedParams?.idCours ?? validatedParams?.id ?? req.params.idCours ?? req.params.id) as string;
        const data = (req.validated?.body as UpdateTestCourseInput) ?? (req.body as UpdateTestCourseInput);
        const course = await this.courseService.updateTestCourse(courseUuid, data, req.auth!);
        return sendSuccess(res, course, 200);
    });
}

export const courseController = new CourseController();

export const listCourses = courseController.listCourses;
export const createCourse = courseController.createCourse;
export const getCourseById = courseController.getCourseById;
export const updateCourse = courseController.updateCourse;
export const deleteCourse = courseController.deleteCourse;
export const publishCourse = courseController.publishCourse;
export const addModule = courseController.addModule;
export const addLesson = courseController.addLesson;
export const updateModule = courseController.updateModule;
export const updateLesson = courseController.updateLesson;
export const reorderModules = courseController.reorderModules;
export const reorderLessons = courseController.reorderLessons;
export const deleteLesson = courseController.deleteLesson;
export const deleteModule = courseController.deleteModule;
export const updateTestCourse = courseController.updateTestCourse;
