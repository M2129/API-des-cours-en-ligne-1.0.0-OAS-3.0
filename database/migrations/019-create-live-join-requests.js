import { DataTypes } from "sequelize";

export async function up({ context: queryInterface }) {
    await queryInterface.createTable("LiveJoinRequests", {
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
        status: {
            type: DataTypes.ENUM("PENDING", "APPROVED", "REJECTED"),
            allowNull: false,
            defaultValue: "PENDING"
        },
        requestedAt: {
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
        "LiveJoinRequests",
        ["liveSessionId", "userId"],
        {
            unique: true,
            name: "uq_live_join_requests_session_user"
        }
    );
}

export async function down({ context: queryInterface }) {
    await queryInterface.dropTable("LiveJoinRequests");
}
