import { DataTypes } from "sequelize";
import { describe, expect, it, vi } from "vitest";
// @ts-expect-error Module JS de migration sans fichier .d.ts
import { down, hasUniqueUuidIndex, up } from "../../database/migrations/010-add-uuid-to-users-and-courses.js";

function createStatefulQueryInterface(options?: {
    initialColumns?: { Users?: Record<string, unknown>; Courses?: Record<string, unknown> };
    initialIndexes?: { Users?: Array<Record<string, unknown>>; Courses?: Array<Record<string, unknown>> };
    nullUuidRows?: { Users?: Array<{ id: number }>; Courses?: Array<{ id: number }> };
}) {
    const columns: Record<"Users" | "Courses", Record<string, unknown>> = {
        Users: { id: {}, ...(options?.initialColumns?.Users ?? {}) },
        Courses: { id: {}, ...(options?.initialColumns?.Courses ?? {}) }
    };
    const indexes: Record<"Users" | "Courses", Array<Record<string, unknown>>> = {
        Users: [...(options?.initialIndexes?.Users ?? [])],
        Courses: [...(options?.initialIndexes?.Courses ?? [])]
    };
    const nullRows: Record<"Users" | "Courses", Array<{ id: number }>> = {
        Users: [...(options?.nullUuidRows?.Users ?? [])],
        Courses: [...(options?.nullUuidRows?.Courses ?? [])]
    };
    const callOrder: string[] = [];

    return {
        callOrder,
        describeTable: vi.fn(async (table: "Users" | "Courses") => ({ ...columns[table] })),
        showIndex: vi.fn(async (table: "Users" | "Courses") => [...indexes[table]]),
        addColumn: vi.fn(
            async (table: "Users" | "Courses", col: string, def: Record<string, unknown>) => {
                callOrder.push(`addColumn:${table}.${col}`);
                columns[table][col] = def;
            }
        ),
        addIndex: vi.fn(
            async (
                table: "Users" | "Courses",
                fields: string[],
                opts: { unique?: boolean; name: string }
            ) => {
                callOrder.push(`addIndex:${table}.${opts.name}`);
                indexes[table].push({
                    name: opts.name,
                    unique: Boolean(opts.unique),
                    fields: fields.map((attribute) => ({ attribute }))
                });
            }
        ),
        removeIndex: vi.fn(async (table: "Users" | "Courses", indexName: string) => {
            callOrder.push(`removeIndex:${table}.${indexName}`);
            indexes[table] = indexes[table].filter((idx) => idx.name !== indexName);
        }),
        removeColumn: vi.fn(async (table: "Users" | "Courses", col: string) => {
            callOrder.push(`removeColumn:${table}.${col}`);
            delete columns[table][col];
        }),
        sequelize: {
            query: vi.fn(async (sql: string) => {
                callOrder.push(`query:${sql}`);
                if (sql.startsWith("SELECT id FROM Users")) {
                    return [nullRows.Users];
                }
                if (sql.startsWith("SELECT id FROM Courses")) {
                    return [nullRows.Courses];
                }
                return [[]];
            })
        }
    };
}

describe("Migration 010-add-uuid-to-users-and-courses", () => {
    it("crée les colonnes uuid sans contrainte unique inline puis les deux index uniques sur tables vides", async () => {
        const qi = createStatefulQueryInterface();

        await up({ context: qi });

        expect(qi.addColumn).toHaveBeenCalledTimes(2);
        expect(qi.addColumn).toHaveBeenNthCalledWith(1, "Users", "uuid", {
            type: DataTypes.CHAR(36),
            allowNull: true
        });
        expect(qi.addColumn).toHaveBeenNthCalledWith(2, "Courses", "uuid", {
            type: DataTypes.CHAR(36),
            allowNull: true
        });

        // Vérifie l'absence de `unique` inline dans addColumn
        for (const call of qi.addColumn.mock.calls) {
            expect(call[2]).not.toHaveProperty("unique");
        }

        expect(qi.addIndex).toHaveBeenCalledTimes(2);
        expect(qi.addIndex).toHaveBeenNthCalledWith(1, "Users", ["uuid"], {
            unique: true,
            name: "users_uuid_unique"
        });
        expect(qi.addIndex).toHaveBeenNthCalledWith(2, "Courses", ["uuid"], {
            unique: true,
            name: "courses_uuid_unique"
        });

        // Aucun UPDATE backfill si les tables sont vides
        const updateQueries = qi.sequelize.query.mock.calls.filter(([sql]) =>
            sql.startsWith("UPDATE ")
        );
        expect(updateQueries).toHaveLength(0);
    });

    it("est idempotente lorsqu'elle est exécutée deux fois", async () => {
        const qi = createStatefulQueryInterface();

        await up({ context: qi });
        await up({ context: qi });

        expect(qi.addColumn).toHaveBeenCalledTimes(2);
        expect(qi.addIndex).toHaveBeenCalledTimes(2);
    });

    it("reprend proprement après création des colonnes mais avant création des index", async () => {
        const qi = createStatefulQueryInterface({
            initialColumns: {
                Users: { uuid: {} },
                Courses: { uuid: {} }
            }
        });

        await up({ context: qi });

        expect(qi.addColumn).not.toHaveBeenCalled();
        expect(qi.addIndex).toHaveBeenCalledTimes(2);
    });

    it("reprend proprement après création du premier index uniquement", async () => {
        const qi = createStatefulQueryInterface({
            initialColumns: {
                Users: { uuid: {} },
                Courses: { uuid: {} }
            },
            initialIndexes: {
                Users: [{ name: "users_uuid_unique", unique: true, fields: [{ attribute: "uuid" }] }]
            }
        });

        await up({ context: qi });

        expect(qi.addColumn).not.toHaveBeenCalled();
        expect(qi.addIndex).toHaveBeenCalledTimes(1);
        expect(qi.addIndex).toHaveBeenCalledWith("Courses", ["uuid"], {
            unique: true,
            name: "courses_uuid_unique"
        });
    });

    it("exécute le backfill UUID() avant l'ajout de l'index lorsque des lignes ont uuid NULL", async () => {
        const qi = createStatefulQueryInterface({
            nullUuidRows: {
                Users: [{ id: 1 }, { id: 2 }],
                Courses: [{ id: 10 }]
            }
        });

        await up({ context: qi });

        expect(qi.sequelize.query).toHaveBeenCalledWith(
            "UPDATE Users SET uuid = (UUID()) WHERE id = 1"
        );
        expect(qi.sequelize.query).toHaveBeenCalledWith(
            "UPDATE Users SET uuid = (UUID()) WHERE id = 2"
        );
        expect(qi.sequelize.query).toHaveBeenCalledWith(
            "UPDATE Courses SET uuid = (UUID()) WHERE id = 10"
        );

        const usersUpdateIdx = qi.callOrder.indexOf(
            "query:UPDATE Users SET uuid = (UUID()) WHERE id = 2"
        );
        const usersAddIndexIdx = qi.callOrder.indexOf("addIndex:Users.users_uuid_unique");
        expect(usersUpdateIdx).toBeGreaterThan(-1);
        expect(usersAddIndexIdx).toBeGreaterThan(usersUpdateIdx);
    });

    it("supprime les index avant les colonnes dans down() et tolère les éléments absents", async () => {
        const qi = createStatefulQueryInterface({
            initialColumns: {
                Users: { uuid: {} },
                Courses: { uuid: {} }
            },
            initialIndexes: {
                Users: [{ name: "users_uuid_unique", unique: true, fields: [{ attribute: "uuid" }] }],
                Courses: [{ name: "courses_uuid_unique", unique: true, fields: [{ attribute: "uuid" }] }]
            }
        });

        await down({ context: qi });

        expect(qi.callOrder).toEqual([
            "removeIndex:Courses.courses_uuid_unique",
            "removeColumn:Courses.uuid",
            "removeIndex:Users.users_uuid_unique",
            "removeColumn:Users.uuid"
        ]);

        // Second down() quand index et colonnes sont déjà absents : aucune erreur ni appel destructif
        await down({ context: qi });
        expect(qi.removeIndex).toHaveBeenCalledTimes(2);
        expect(qi.removeColumn).toHaveBeenCalledTimes(2);
    });

    it("valide hasUniqueUuidIndex selon unicité, unicité de colonne et indépendance du nom", async () => {
        // 1. Index unique users_uuid_unique sur uuid : valide
        const qiValidNamed = createStatefulQueryInterface({
            initialIndexes: {
                Users: [{ name: "users_uuid_unique", unique: true, fields: [{ attribute: "uuid" }] }]
            }
        });
        expect(await hasUniqueUuidIndex(qiValidNamed, "Users")).toBe(true);

        // 2. Index unique portant un autre nom sur uuid : valide
        const qiValidOtherName = createStatefulQueryInterface({
            initialIndexes: {
                Users: [{ name: "custom_uuid_idx", unique: true, fields: [{ attribute: "uuid" }] }]
            }
        });
        expect(await hasUniqueUuidIndex(qiValidOtherName, "Users")).toBe(true);

        // 3. Index non unique nommé users_uuid_unique : invalide et recréé par up()
        const qiNonUnique = createStatefulQueryInterface({
            initialColumns: { Users: { uuid: {} }, Courses: { uuid: {} } },
            initialIndexes: {
                Users: [{ name: "users_uuid_unique", unique: false, fields: [{ attribute: "uuid" }] }],
                Courses: [{ name: "courses_uuid_unique", unique: true, fields: [{ attribute: "uuid" }] }]
            }
        });
        expect(await hasUniqueUuidIndex(qiNonUnique, "Users")).toBe(false);
        await up({ context: qiNonUnique });
        expect(qiNonUnique.addIndex).toHaveBeenCalledTimes(1);
        expect(qiNonUnique.addIndex).toHaveBeenCalledWith("Users", ["uuid"], {
            unique: true,
            name: "users_uuid_unique"
        });

        // 4. Index unique composé de plusieurs colonnes dont uuid : invalide et recréé par up()
        const qiComposite = createStatefulQueryInterface({
            initialColumns: { Users: { uuid: {} }, Courses: { uuid: {} } },
            initialIndexes: {
                Users: [
                    {
                        name: "users_id_uuid_unique",
                        unique: true,
                        fields: [{ attribute: "id" }, { attribute: "uuid" }]
                    }
                ],
                Courses: [{ name: "courses_uuid_unique", unique: true, fields: [{ attribute: "uuid" }] }]
            }
        });
        expect(await hasUniqueUuidIndex(qiComposite, "Users")).toBe(false);
        await up({ context: qiComposite });
        expect(qiComposite.addIndex).toHaveBeenCalledTimes(1);
        expect(qiComposite.addIndex).toHaveBeenCalledWith("Users", ["uuid"], {
            unique: true,
            name: "users_uuid_unique"
        });

        // 5. Aucun index : invalide
        const qiNone = createStatefulQueryInterface();
        expect(await hasUniqueUuidIndex(qiNone, "Users")).toBe(false);
    });
});
