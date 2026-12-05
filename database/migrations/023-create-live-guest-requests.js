import { DataTypes } from "sequelize";

export async function up({ context: queryInterface }) {
    await queryInterface.addColumn("LiveSessions", "guestCounter", {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    });

    await queryInterface.createTable("LiveGuestRequests", {
        id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            autoIncrement: true,
            primaryKey: true
        },
        uuid: {
            type: DataTypes.CHAR(36),
            allowNull: false,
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
            allowNull: false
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
        },
        createdAt: {
            type: DataTypes.DATE,
            allowNull: false
        },
        updatedAt: {
            type: DataTypes.DATE,
            allowNull: false
        }
    });

    await queryInterface.addIndex(
        "LiveGuestRequests",
        ["liveSessionId", "guestNumber"],
        {
            unique: true,
            name: "uq_live_guest_requests_session_number"
        }
    );

    await queryInterface.addIndex(
        "LiveGuestRequests",
        ["liveSessionId", "status"],
        {
            name: "idx_live_guest_requests_session_status"
        }
    );

    await queryInterface.addIndex("LiveGuestRequests", ["expiresAt"], {
        name: "idx_live_guest_requests_expires_at"
    });
}

export async function down({ context: queryInterface }) {
    await queryInterface.dropTable("LiveGuestRequests");
    await queryInterface.removeColumn("LiveSessions", "guestCounter");
}
