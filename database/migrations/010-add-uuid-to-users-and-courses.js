import { DataTypes } from "sequelize";

async function hasColumn(queryInterface, tableName, columnName) {
    const tableDescription = await queryInterface.describeTable(tableName);
    return Object.prototype.hasOwnProperty.call(tableDescription, columnName);
}

export async function hasUniqueUuidIndex(queryInterface, tableName) {
    const indexes = await queryInterface.showIndex(tableName);
    if (!Array.isArray(indexes)) {
        return false;
    }

    return indexes.some((idx) => {
        if (!idx || idx.unique !== true || !Array.isArray(idx.fields) || idx.fields.length !== 1) {
            return false;
        }
        const field = idx.fields[0];
        const fieldName = typeof field === "string" ? field : (field?.attribute || field?.name);
        return fieldName === "uuid";
    });
}

async function hasIndexByName(queryInterface, tableName, indexName) {
    const indexes = await queryInterface.showIndex(tableName);
    if (!Array.isArray(indexes)) {
        return false;
    }

    return indexes.some(
        (idx) => idx?.name && idx.name.toLowerCase() === indexName.toLowerCase()
    );
}

async function ensureUuidColumnAndIndex(queryInterface, tableName, indexName) {
    if (!(await hasColumn(queryInterface, tableName, "uuid"))) {
        await queryInterface.addColumn(tableName, "uuid", {
            type: DataTypes.CHAR(36),
            allowNull: true
        });
    }

    const [rows] = await queryInterface.sequelize.query(
        `SELECT id FROM ${tableName} WHERE uuid IS NULL`
    );
    for (const row of rows) {
        await queryInterface.sequelize.query(
            `UPDATE ${tableName} SET uuid = (UUID()) WHERE id = ${row.id}`
        );
    }

    if (!(await hasUniqueUuidIndex(queryInterface, tableName))) {
        await queryInterface.addIndex(tableName, ["uuid"], {
            unique: true,
            name: indexName
        });
    }
}

async function removeUuidIndexAndColumn(queryInterface, tableName, indexName) {
    if (await hasIndexByName(queryInterface, tableName, indexName)) {
        await queryInterface.removeIndex(tableName, indexName);
    }

    if (await hasColumn(queryInterface, tableName, "uuid")) {
        await queryInterface.removeColumn(tableName, "uuid");
    }
}

export async function up({ context: queryInterface }) {
    await ensureUuidColumnAndIndex(queryInterface, "Users", "users_uuid_unique");
    await ensureUuidColumnAndIndex(queryInterface, "Courses", "courses_uuid_unique");
}

export async function down({ context: queryInterface }) {
    await removeUuidIndexAndColumn(queryInterface, "Courses", "courses_uuid_unique");
    await removeUuidIndexAndColumn(queryInterface, "Users", "users_uuid_unique");
}
