import express from "express";
import cors from "cors";
import type { Request, Response, Express } from "express";
import swaggerUi from "swagger-ui-express";
import { swaggerDocument } from "./config/swagger.js";
import { sequelize } from "./database/sequelize.js";
import "./database/models.js";

import { env } from "./config/env.js";
import authRoutes from "./modules/auth/auth.routes.js";

import roleRoutes from "./modules/demo/demo.routes.js";

import userRoutes from "./modules/users/user.routes.js";
import courseRoutes from "./modules/courses/course.routes.js";
import { errorHandler } from "./middlewares/error-handler.js";
import { notFound } from "./middlewares/not-found.js";
import { authenticate } from "./middlewares/auth.middleware.js";
import { authorize } from "./middlewares/authorize.middleware.js";
import { validateBody, validateParams, validateQuery } from "./middlewares/validate.js";
import { bulkEnroll, getTeacherStudents, getTopLearners } from "./modules/enrollments/enrollment.controller.js";
import {
    bulkEnrollSchema,
    courseIdOrIdCoursParamSchema,
    profIdParamSchema,
    teacherStudentsQuerySchema,
    topLearnersParamSchema
} from "./modules/enrollments/enrollment.schema.js";
import { updateTestCourse } from "./modules/courses/course.controller.js";
import {
    testCourseIdParamSchema,
    updateTestCourseSchema
} from "./modules/courses/course.schema.js";

import enrollmentRoutes from "./modules/enrollments/enrollment.routes.js";
import progressRoutes from "./modules/progress/progress.routes.js";
import studentRoutes from "./modules/enrollments/student.routes.js";
import liveRoutes from "./modules/lives/live.routes.js";

const app: Express = express();

// Faire confiance au premier reverse proxy (ex: Railway) sans accepter une chaîne de proxies arbitraire
app.set("trust proxy", 1);

app.use(cors({
    origin(origin, callback) {
        if (!origin || env.corsOrigins.includes(origin)) {
            return callback(null, true);
        }
        return callback(null, false);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
        "Authorization",
        "Content-Type",
        "x-live-public-token",
        "x-live-guest-token"
    ],
    credentials: true
}));

app.use(express.json());
if (env.nodeEnv !== "production") {
    app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}

app.get("/", (req: Request, res: Response) => {
    res.send("Bienvenue sur mon serveur Node.js !");
});

app.use("/api/auth", authRoutes);
if (env.nodeEnv !== "production") {
    app.use("/api/test/roles", roleRoutes);
}
app.use("/api/users", userRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/enrollments", enrollmentRoutes);
app.use("/api/enrollments", progressRoutes);
app.use("/api/students", studentRoutes);
app.use("/students", studentRoutes);
app.use("/api/lives", liveRoutes);

// Endpoint test/courses/:idCours/enrolls (désactivé en production)
if (env.nodeEnv !== "production") {
    app.post(
        [
            "/test/courses/:idCours/enrolls",
            "/test/courses/:id/enrolls",
            "/api/test/courses/:idCours/enrolls",
            "/api/test/courses/:id/enrolls"
        ],
        authenticate,
        authorize("ADMIN", "TEACHER"),
        validateParams(courseIdOrIdCoursParamSchema),
        validateBody(bulkEnrollSchema),
        bulkEnroll
    );
}

// Endpoint modifier partiellement un cours test/courses/:idCours (uniquement en environnement de test)
if (env.nodeEnv === "test") {
    app.patch(
        [
            "/api/test/courses/:idCours",
            "/api/test/courses/:id",
            "/test/courses/:idCours",
            "/test/courses/:id"
        ],
        authenticate,
        authorize("ADMIN", "TEACHER"),
        validateParams(testCourseIdParamSchema),
        validateBody(updateTestCourseSchema),
        updateTestCourse
    );
}

// Endpoint afficher tous les learners qui font le cours d'un prof donne /api/students/prof/:idProf
app.get(
    [
        "/api/students/prof/:idProf",
        "/api/students/prof/:id",
        "/students/prof/:idProf",
        "/students/prof/:id"
    ],
    authenticate,
    validateParams(profIdParamSchema),
    validateQuery(teacherStudentsQuerySchema),
    getTeacherStudents
);

app.get(
    [
        "/api/learners/top/:rang",
        "/learners/top/:rang"
    ],
    authenticate,
    authorize("ADMIN", "TEACHER"),
    validateParams(topLearnersParamSchema),
    getTopLearners
);

app.get("/health", (req: Request, res: Response) => {
    res.json({ status: "ok", uptime: process.uptime() });
});

app.get("/health/database", async (req: Request, res: Response) => {
    try {
        await sequelize.authenticate();
        res.json({ status: "ok" });
    } catch (error) {
        console.error(
            "Échec du healthcheck base de données :",
            error instanceof Error ? error.name : "UnknownError"
        );
        res.status(503).json({
            status: "error",
            message: "Base de données inaccessible"
        });
    }
});

app.use(notFound);
app.use(errorHandler);

export default app;
