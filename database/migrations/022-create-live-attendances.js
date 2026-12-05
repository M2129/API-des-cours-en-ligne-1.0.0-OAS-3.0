import { DataTypes } from "sequelize";

export async function up({ context: queryInterface }) {
    await queryInterface.createTable("LiveAttendances", {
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
        confirmedAt: {
            type: DataTypes.DATE,
            allowNull: false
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
        "LiveAttendances",
        ["liveSessionId", "userId"],
        {
            unique: true,
            name: "uq_live_attendances_session_user"
        }
    );

    await queryInterface.addIndex(
        "LiveAttendances",
        ["liveSessionId", "confirmedAt"],
        {
            name: "idx_live_attendances_session_confirmed"
        }
    );
}

export async function down({ context: queryInterface }) {
    await queryInterface.dropTable("LiveAttendances");
}
