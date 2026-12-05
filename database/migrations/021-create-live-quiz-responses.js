import { DataTypes } from "sequelize";

export async function up({ context: queryInterface }) {
    await queryInterface.createTable("LiveQuizResponses", {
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
        "LiveQuizResponses",
        ["liveQuizId", "userId"],
        {
            unique: true,
            name: "uq_live_quiz_responses_quiz_user"
        }
    );
}

export async function down({ context: queryInterface }) {
    await queryInterface.dropTable("LiveQuizResponses");
}
