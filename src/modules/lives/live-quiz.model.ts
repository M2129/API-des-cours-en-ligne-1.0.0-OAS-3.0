import { DataTypes } from "sequelize";
import { sequelize } from "../../database/sequelize.js";

export const LiveQuiz = sequelize.define(
    "LiveQuiz",
    {
        uuid: {
            type: DataTypes.CHAR(36),
            allowNull: false,
            defaultValue: DataTypes.UUIDV4,
            unique: true
        },
        liveSessionId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
                model: "LiveSessions",
                key: "id"
            },
            onDelete: "CASCADE",
            onUpdate: "CASCADE"
        },
        createdBy: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
                model: "Users",
                key: "id"
            },
            onDelete: "RESTRICT",
            onUpdate: "CASCADE"
        },
        question: {
            type: DataTypes.STRING(500),
            allowNull: false
        },
        optionsJson: {
            type: DataTypes.JSON,
            allowNull: false
        },
        correctOptionIndex: {
            type: DataTypes.INTEGER,
            allowNull: false
        },
        status: {
            type: DataTypes.ENUM("OPEN", "CLOSED"),
            allowNull: false,
            defaultValue: "OPEN"
        },
        resultsPublished: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        openedAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        },
        closedAt: {
            type: DataTypes.DATE,
            allowNull: true
        }
    },
    {
        tableName: "LiveQuizzes"
    }
);
