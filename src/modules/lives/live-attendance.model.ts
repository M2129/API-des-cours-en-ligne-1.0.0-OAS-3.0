import { DataTypes } from "sequelize";
import { sequelize } from "../../database/sequelize.js";

export const LiveAttendance = sequelize.define(
    "LiveAttendance",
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
        confirmedAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        }
    },
    {
        tableName: "LiveAttendances"
    }
);
