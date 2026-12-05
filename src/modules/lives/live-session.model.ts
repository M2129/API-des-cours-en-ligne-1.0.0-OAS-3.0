import { DataTypes } from "sequelize";
import { sequelize } from "../../database/sequelize.js";

export const LiveSession = sequelize.define(
    "LiveSession",
    {
        uuid: {
            type: DataTypes.CHAR(36),
            allowNull: false,
            defaultValue: DataTypes.UUIDV4,
            unique: true
        },
        courseId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
                model: "Courses",
                key: "id"
            },
            onDelete: "CASCADE",
            onUpdate: "CASCADE"
        },
        teacherId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
                model: "Users",
                key: "id"
            },
            onDelete: "RESTRICT",
            onUpdate: "CASCADE"
        },
        roomName: {
            type: DataTypes.STRING(128),
            allowNull: false,
            unique: true
        },
        title: {
            type: DataTypes.STRING(255),
            allowNull: true
        },
        accessMode: {
            type: DataTypes.ENUM(
                "ENROLLED_ONLY",
                "PUBLIC_DIRECT",
                "PUBLIC_WAITING_ROOM"
            ),
            allowNull: false,
            defaultValue: "ENROLLED_ONLY"
        },
        publicLinkEnabled: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        publicTokenHash: {
            type: DataTypes.STRING(64),
            allowNull: true
        },
        guestCounter: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0
        },
        status: {
            type: DataTypes.ENUM("LIVE", "ENDED"),
            allowNull: false,
            defaultValue: "LIVE"
        },
        startedAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        },
        endedAt: {
            type: DataTypes.DATE,
            allowNull: true
        }
    },
    {
        tableName: "LiveSessions"
    }
);
