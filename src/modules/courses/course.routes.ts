import { Router } from "express";
import { env } from "../../config/env.js";
import { authenticate } from "../../middlewares/auth.middleware.js";
import { authorize } from "../../middlewares/authorize.middleware.js";
import { optionalAuthenticate } from "../../middlewares/optional-auth.middleware.js";
import { validateBody, validateParams, validateQuery } from "../../middlewares/validate.js";
import {
    bulkEnroll,
    enrollLearner,
    getCourseEnrollments,
    selfEnroll
} from "../enrollments/enrollment.controller.js";
import {
    bulkEnrollSchema,
    courseIdOrIdCoursParamSchema,
    createEnrollmentSchema
} from "../enrollments/enrollment.schema.js";
import {
    courseIdParamSchema,
    createCourseSchema,
    createLessonSchema,
    createModuleSchema,
    lessonIdParamSchema,
    listCoursesQuerySchema,
    moduleIdParamSchema,
    reorderLessonsSchema,
    reorderModulesSchema,
    updateCourseSchema,
    updateLessonSchema,
    updateModuleSchema
} from "./course.schema.js";
import { courseController } from "./course.controller.js";

const router = Router();

router.get("/", optionalAuthenticate, validateQuery(listCoursesQuerySchema), courseController.listCourses);

router.post(
    "/",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateBody(createCourseSchema),
    courseController.createCourse
);


router.post(
    "/modules/:moduleId/lessons",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(moduleIdParamSchema),
    validateBody(createLessonSchema),
    courseController.addLesson
);

router.patch(
    "/modules/:moduleId/lessons/reorder",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(moduleIdParamSchema),
    validateBody(reorderLessonsSchema),
    courseController.reorderLessons
);

router.patch(
    "/modules/:moduleId",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(moduleIdParamSchema),
    validateBody(updateModuleSchema),
    courseController.updateModule
);

router.delete(
    "/modules/:moduleId",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(moduleIdParamSchema),
    courseController.deleteModule
);

router.patch(
    "/lessons/:lessonId",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(lessonIdParamSchema),
    validateBody(updateLessonSchema),
    courseController.updateLesson
);

router.delete(
    "/lessons/:lessonId",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(lessonIdParamSchema),
    courseController.deleteLesson
);

router.patch(
    "/:id/modules/reorder",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(courseIdParamSchema),
    validateBody(reorderModulesSchema),
    courseController.reorderModules
);

router.get(
    "/:id",
    optionalAuthenticate,
    validateParams(courseIdParamSchema),
    courseController.getCourseById
);

router.patch(
    "/:id",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(courseIdParamSchema),
    validateBody(updateCourseSchema),
    courseController.updateCourse
);

router.delete(
    "/:id",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(courseIdParamSchema),
    courseController.deleteCourse
);

router.post(
    "/:id/publish",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(courseIdParamSchema),
    courseController.publishCourse
);

router.get(
    "/:id/enrollments",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(courseIdParamSchema),
    getCourseEnrollments
);

router.post(
    "/:id/enrollments",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(courseIdParamSchema),
    validateBody(createEnrollmentSchema),
    enrollLearner
);

router.post(
    "/:id/enroll",
    authenticate,
    authorize("LEARNER"),
    validateParams(courseIdParamSchema),
    selfEnroll
);

if (env.nodeEnv !== "production") {
    router.post(
        ["/test/courses/:id/enrolls", "/test/courses/:idCours/enrolls"],
        authenticate,
        authorize("ADMIN", "TEACHER"),
        validateParams(courseIdOrIdCoursParamSchema),
        validateBody(bulkEnrollSchema),
        bulkEnroll
    );
}

router.post(
    "/:id/modules",
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(courseIdParamSchema),
    validateBody(createModuleSchema),
    courseController.addModule
);

export default router;
