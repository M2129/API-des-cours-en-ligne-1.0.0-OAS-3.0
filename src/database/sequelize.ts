import { Sequelize, type Options } from "sequelize";
import { env } from "../config/env.js";

export function buildSequelizeOptions(config = env): Options {
	const options: Options = {
		host: config.dbHost,
		port: config.dbPort,
		dialect: "mysql",
		logging: false,
		pool: {
			max: config.dbPoolMax,
			min: config.dbPoolMin,
			acquire: config.dbPoolAcquireMs,
			idle: config.dbPoolIdleMs
		}
	};

	if (config.dbSsl) {
		options.dialectOptions = {
			ssl: {
				rejectUnauthorized: true,
				...(config.dbSslCa ? { ca: config.dbSslCa } : {})
			}
		};
	}

	return options;
}

export const sequelize = new Sequelize(
	env.dbName,
	env.dbUser,
	env.dbPass,
	buildSequelizeOptions(env)
);

export async function connectDatabase(): Promise<void> {
	await sequelize.authenticate();
}

export async function disconnectDatabase(): Promise<void> {
	await sequelize.close();
}
