import { DataTypes } from "sequelize";

export async function up({ context: queryInterface }) {
    await queryInterface.createTable("LiveSessions", {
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
        status: {
            type: DataTypes.ENUM("LIVE", "ENDED"),
            allowNull: false,
            defaultValue: "LIVE"
        },
        startedAt: {
            type: DataTypes.DATE,
            allowNull: false
        },
        endedAt: {
            type: DataTypes.DATE,
            allowNull: true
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

    await queryInterface.addIndex("LiveSessions", ["courseId", "status"], {
        name: "idx_live_sessions_course_status"
    });
    await queryInterface.addIndex("LiveSessions", ["teacherId", "status"], {
        name: "idx_live_sessions_teacher_status"
    });
}

export async function down({ context: queryInterface }) {
    await queryInterface.dropTable("LiveSessions");
}
