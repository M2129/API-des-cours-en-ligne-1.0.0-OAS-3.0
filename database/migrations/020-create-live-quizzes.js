import { DataTypes } from "sequelize";

export async function up({ context: queryInterface }) {
    await queryInterface.createTable("LiveQuizzes", {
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
            allowNull: false
        },
        closedAt: {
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

    await queryInterface.addIndex("LiveQuizzes", ["liveSessionId", "status"], {
        name: "idx_live_quizzes_session_status"
    });
}

export async function down({ context: queryInterface }) {
    await queryInterface.dropTable("LiveQuizzes");
}
