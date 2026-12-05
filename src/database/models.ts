import { LoginLog } from "../modules/auth/login-log.model.js";
import { RefreshToken } from "../modules/auth/refresh-token.model.js";
import { AuthToken } from "../modules/auth/auth-token.model.js";
import { User } from "../modules/users/user.model.js";
import { Course } from "../modules/courses/course.model.js";
import { Module } from "../modules/modules/module.model.js";
import { Lesson } from "../modules/lessons/lesson.model.js";
import { Enrollment } from "../modules/enrollments/enrollment.model.js";
import { LessonProgress } from "../modules/progress/lesson-progress.model.js";
import { LiveSession } from "../modules/lives/live-session.model.js";
import { LiveJoinRequest } from "../modules/lives/live-join-request.model.js";
import { LiveQuiz } from "../modules/lives/live-quiz.model.js";
import { LiveQuizResponse } from "../modules/lives/live-quiz-response.model.js";
import { LiveAttendance } from "../modules/lives/live-attendance.model.js";
import { LiveGuestRequest } from "../modules/lives/live-guest-request.model.js";

User.hasMany(Course, {
	as: "taughtCourses",
	foreignKey: "teacherId"
});

Course.belongsTo(User, {
	as: "teacher",
	foreignKey: "teacherId"
});

Course.hasMany(Module, {
	as: "modules",
	foreignKey: "courseId"
});

Module.belongsTo(Course, {
	as: "course",
	foreignKey: "courseId"
});

Module.hasMany(Lesson, {
	as: "lessons",
	foreignKey: "moduleId"
});

Lesson.belongsTo(Module, {
	as: "module",
	foreignKey: "moduleId"
});

Course.hasMany(Enrollment, {
	as: "enrollments",
	foreignKey: "courseId"
});

Enrollment.belongsTo(Course, {
	as: "course",
	foreignKey: "courseId"
});

User.hasMany(Enrollment, {
	as: "enrollments",
	foreignKey: "learnerId"
});

Enrollment.belongsTo(User, {
	as: "learner",
	foreignKey: "learnerId"
});

Enrollment.hasMany(LessonProgress, {
	as: "lessonProgress",
	foreignKey: "enrollmentId"
});

LessonProgress.belongsTo(Enrollment, {
	as: "enrollment",
	foreignKey: "enrollmentId"
});

Lesson.hasMany(LessonProgress, {
	as: "progressRecords",
	foreignKey: "lessonId"
});

LessonProgress.belongsTo(Lesson, {
	as: "lesson",
	foreignKey: "lessonId"
});

User.hasMany(AuthToken, {
	as: "authTokens",
	foreignKey: "userId"
});

AuthToken.belongsTo(User, {
	as: "user",
	foreignKey: "userId"
});

Course.hasMany(LiveSession, {
	as: "liveSessions",
	foreignKey: "courseId"
});

LiveSession.belongsTo(Course, {
	as: "course",
	foreignKey: "courseId"
});

User.hasMany(LiveSession, {
	as: "taughtLives",
	foreignKey: "teacherId"
});

LiveSession.belongsTo(User, {
	as: "teacher",
	foreignKey: "teacherId"
});

LiveSession.hasMany(LiveJoinRequest, {
	as: "joinRequests",
	foreignKey: "liveSessionId"
});

LiveJoinRequest.belongsTo(LiveSession, {
	as: "liveSession",
	foreignKey: "liveSessionId"
});

User.hasMany(LiveJoinRequest, {
	as: "liveJoinRequests",
	foreignKey: "userId"
});

LiveJoinRequest.belongsTo(User, {
	as: "user",
	foreignKey: "userId"
});

LiveJoinRequest.belongsTo(User, {
	as: "reviewer",
	foreignKey: "reviewedBy"
});

LiveSession.hasMany(LiveQuiz, {
	as: "quizzes",
	foreignKey: "liveSessionId"
});

LiveQuiz.belongsTo(LiveSession, {
	as: "liveSession",
	foreignKey: "liveSessionId"
});

User.hasMany(LiveQuiz, {
	as: "createdLiveQuizzes",
	foreignKey: "createdBy"
});

LiveQuiz.belongsTo(User, {
	as: "creator",
	foreignKey: "createdBy"
});

LiveQuiz.hasMany(LiveQuizResponse, {
	as: "responses",
	foreignKey: "liveQuizId"
});

LiveQuizResponse.belongsTo(LiveQuiz, {
	as: "quiz",
	foreignKey: "liveQuizId"
});

User.hasMany(LiveQuizResponse, {
	as: "liveQuizResponses",
	foreignKey: "userId"
});

LiveQuizResponse.belongsTo(User, {
	as: "user",
	foreignKey: "userId"
});

LiveSession.hasMany(LiveAttendance, {
	as: "attendances",
	foreignKey: "liveSessionId"
});

LiveAttendance.belongsTo(LiveSession, {
	as: "liveSession",
	foreignKey: "liveSessionId"
});

User.hasMany(LiveAttendance, {
	as: "liveAttendances",
	foreignKey: "userId"
});

LiveAttendance.belongsTo(User, {
	as: "user",
	foreignKey: "userId"
});

LiveSession.hasMany(LiveGuestRequest, {
	as: "guestRequests",
	foreignKey: "liveSessionId"
});

LiveGuestRequest.belongsTo(LiveSession, {
	as: "liveSession",
	foreignKey: "liveSessionId"
});

LiveGuestRequest.belongsTo(User, {
	as: "reviewer",
	foreignKey: "reviewedBy"
});

export {
	LoginLog,
	RefreshToken,
	AuthToken,
	User,
	Course,
	Module,
	Lesson,
	Enrollment,
	LessonProgress,
	LiveSession,
	LiveJoinRequest,
	LiveQuiz,
	LiveQuizResponse,
	LiveAttendance,
	LiveGuestRequest
};
