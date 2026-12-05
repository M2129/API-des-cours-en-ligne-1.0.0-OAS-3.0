import type { Server } from "node:http";
import app from "./app.js";
import { env } from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./database/sequelize.js";

// Enregistrement des modèles Sequelize
import "./database/models.js";

const SHUTDOWN_TIMEOUT_MS = 10_000;

export type ShutdownDeps = {
    getServer: () => Server | null;
    disconnectDb: () => Promise<void>;
    exit: (code: number) => void;
    timeoutMs?: number;
};

export function createShutdownHandler(deps: ShutdownDeps) {
    let isShuttingDown = false;

    return async function shutdown(reason: string, exitCode = 0): Promise<void> {
        if (isShuttingDown) {
            return;
        }
        isShuttingDown = true;

        console.log(`Arrêt gracieux déclenché (${reason})...`);

        const timeoutMs = deps.timeoutMs ?? SHUTDOWN_TIMEOUT_MS;
        let finalCode = exitCode;
        const forceTimer = setTimeout(() => {
            console.error("Délai d'arrêt gracieux dépassé, arrêt forcé.");
            deps.exit(1);
        }, timeoutMs);
        forceTimer.unref?.();

        try {
            const activeServer = deps.getServer();
            if (activeServer) {
                await new Promise<void>((resolve, reject) => {
                    activeServer.close((err) => {
                        if (err) {
                            reject(err);
                            return;
                        }
                        resolve();
                    });
                });
                console.log("Serveur HTTP fermé.");
            }
        } catch (error) {
            console.error("Erreur lors de la fermeture du serveur HTTP :", error);
            finalCode = 1;
        }

        try {
            await deps.disconnectDb();
            console.log("Connexion MySQL fermée.");
        } catch (error) {
            console.error("Erreur lors de la fermeture MySQL :", error);
            finalCode = 1;
        }

        clearTimeout(forceTimer);
        deps.exit(finalCode);
    };
}

export async function startServer() {
    let server: Server | null = null;

    const shutdown = createShutdownHandler({
        getServer: () => server,
        disconnectDb: disconnectDatabase,
        exit: (code) => process.exit(code)
    });

    process.on("SIGTERM", () => {
        void shutdown("SIGTERM", 0);
    });
    process.on("SIGINT", () => {
        void shutdown("SIGINT", 0);
    });
    process.on("unhandledRejection", (reason) => {
        console.error("Promesse rejetée non gérée :", reason);
        void shutdown("unhandledRejection", 1);
    });
    process.on("uncaughtException", (error) => {
        console.error("Exception non interceptée :", error);
        void shutdown("uncaughtException", 1);
    });

    try {
        await connectDatabase();
        console.log("Connexion MySQL réussie !");

        server = app.listen(env.port, () => {
            console.log(`Serveur démarré sur le port ${env.port}`);
            console.log(`Environnement : ${env.nodeEnv}`);
        });
    } catch (error) {
        console.error("Erreur lors du démarrage :", error);
        process.exit(1);
    }
}

if (process.env.NODE_ENV !== "test") {
    void startServer();
}
