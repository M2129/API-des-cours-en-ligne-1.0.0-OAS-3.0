import { DataTypes } from "sequelize";
import { describe, expect, it, vi } from "vitest";
// @ts-expect-error Module JS de migration sans fichier .d.ts
import { down, up } from "../../database/migrations/009-add-category-to-courses.js";

describe("Migration 009-add-category-to-courses", () => {
    it("n'appelle pas addColumn si Courses.category existe déjà", async () => {
        const queryInterface = {
            describeTable: vi.fn().mockResolvedValue({
                id: {},
                category: {}
            }),
            addColumn: vi.fn(),
            removeColumn: vi.fn()
        };

        await up({ context: queryInterface });

        expect(queryInterface.describeTable).toHaveBeenCalledWith("Courses");
        expect(queryInterface.addColumn).not.toHaveBeenCalled();
    });

    it("ajoute Courses.category avec la définition exacte si la colonne est absente", async () => {
        const queryInterface = {
            describeTable: vi.fn().mockResolvedValue({
                id: {},
                title: {}
            }),
            addColumn: vi.fn().mockResolvedValue(undefined),
            removeColumn: vi.fn()
        };

        await up({ context: queryInterface });

        expect(queryInterface.describeTable).toHaveBeenCalledWith("Courses");
        expect(queryInterface.addColumn).toHaveBeenCalledTimes(1);
        expect(queryInterface.addColumn).toHaveBeenCalledWith(
            "Courses",
            "category",
            {
                type: DataTypes.ENUM("Dev", "Data", "other"),
                allowNull: false,
                defaultValue: "other"
            }
        );
    });

    it("préserve le rollback down() via removeColumn", async () => {
        const queryInterface = {
            describeTable: vi.fn(),
            addColumn: vi.fn(),
            removeColumn: vi.fn().mockResolvedValue(undefined)
        };

        await down({ context: queryInterface });

        expect(queryInterface.removeColumn).toHaveBeenCalledTimes(1);
        expect(queryInterface.removeColumn).toHaveBeenCalledWith(
            "Courses",
            "category"
        );
    });
});
