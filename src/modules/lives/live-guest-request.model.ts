import { DataTypes } from "sequelize";
import { sequelize } from "../../database/sequelize.js";

export const LiveGuestRequest = sequelize.define(
    "LiveGuestRequest",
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
        guestNumber: {
            type: DataTypes.INTEGER,
            allowNull: false
        },
        displayName: {
            type: DataTypes.STRING(100),
            allowNull: false
        },
        guestTokenHash: {
            type: DataTypes.STRING(64),
            allowNull: false
        },
        status: {
            type: DataTypes.ENUM(
                "PENDING",
                "APPROVED",
                "REJECTED",
                "REVOKED",
                "EXPIRED"
            ),
            allowNull: false,
            defaultValue: "PENDING"
        },
        requestedAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        },
        expiresAt: {
            type: DataTypes.DATE,
            allowNull: false
        },
        reviewedAt: {
            type: DataTypes.DATE,
            allowNull: true
        },
        reviewedBy: {
            type: DataTypes.INTEGER,
            allowNull: true,
            references: {
                model: "Users",
                key: "id"
            },
            onDelete: "SET NULL",
            onUpdate: "CASCADE"
        }
    },
    {
        tableName: "LiveGuestRequests"
    }
);
