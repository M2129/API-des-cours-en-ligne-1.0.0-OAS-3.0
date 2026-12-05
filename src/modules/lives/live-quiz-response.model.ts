import { DataTypes } from "sequelize";
import { sequelize } from "../../database/sequelize.js";

export const LiveQuizResponse = sequelize.define(
    "LiveQuizResponse",
    {
        uuid: {
            type: DataTypes.CHAR(36),
            allowNull: false,
            defaultValue: DataTypes.UUIDV4,
            unique: true
        },
        liveQuizId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
                model: "LiveQuizzes",
                key: "id"
            },
            onDelete: "CASCADE",
            onUpdate: "CASCADE"
        },
        userId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
                model: "Users",
                key: "id"
            },
            onDelete: "CASCADE",
            onUpdate: "CASCADE"
        },
        selectedOptionIndex: {
            type: DataTypes.INTEGER,
            allowNull: false
        },
        isCorrect: {
            type: DataTypes.BOOLEAN,
            allowNull: false
        },
        respondedAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        }
    },
    {
        tableName: "LiveQuizResponses"
    }
);
