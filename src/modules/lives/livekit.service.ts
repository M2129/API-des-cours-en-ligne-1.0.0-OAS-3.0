import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { env } from "../../config/env.js";
import { ServiceUnavailableError } from "../../shared/errors.js";

export type LiveKitParticipantRole =
    | "TEACHER_OWNER"
    | "LEARNER"
    | "ADMIN"
    | "GUEST";

export type LiveKitConfig = {
    url: string;
    apiKey: string;
    apiSecret: string;
};

export type LiveKitTokenPayload = {
    roomName: string;
    identity: string;
    name: string;
    role: LiveKitParticipantRole;
    metadata?: string;
    ttlSeconds?: number;
};

export type LiveKitTokenResult = {
    token: string;
    url: string;
    identity: string;
    roomName: string;
    expiresInSeconds: number;
};

const DEFAULT_TOKEN_TTL_SECONDS = 2 * 60 * 60; // 2 heures

export type RoomServiceLike = {
    deleteRoom(roomName: string): Promise<void>;
    removeParticipant(roomName: string, identity: string): Promise<void>;
};

export class LiveKitService {
    constructor(
        private readonly configProvider: () => LiveKitConfig = () => ({
            url: env.livekitUrl,
            apiKey: env.livekitApiKey,
            apiSecret: env.livekitApiSecret
        }),
        private readonly roomClientFactory: (
            httpUrl: string,
            apiKey: string,
            apiSecret: string
        ) => RoomServiceLike = (httpUrl, apiKey, apiSecret) =>
            new RoomServiceClient(httpUrl, apiKey, apiSecret)
    ) {}

    assertConfigured(): LiveKitConfig {
        const config = this.configProvider();

        if (!config.url || !config.apiKey || !config.apiSecret) {
            throw new ServiceUnavailableError(
                "Le service de visioconférence LiveKit n'est pas configuré"
            );
        }

        return config;
    }

    async buildParticipantToken(
        payload: LiveKitTokenPayload
    ): Promise<LiveKitTokenResult> {
        const config = this.assertConfigured();
        const isAdminObserver = payload.role === "ADMIN";
        const ttl = payload.ttlSeconds ?? DEFAULT_TOKEN_TTL_SECONDS;

        const token = new AccessToken(config.apiKey, config.apiSecret, {
            identity: payload.identity,
            name: payload.name,
            ttl,
            ...(payload.metadata !== undefined
                ? { metadata: payload.metadata }
                : {})
        });

        token.addGrant({
            roomJoin: true,
            room: payload.roomName,
            canPublish: !isAdminObserver,
            canSubscribe: true,
            canPublishData: !isAdminObserver,
            roomAdmin: false
        });

        const jwt = await token.toJwt();

        return {
            token: jwt,
            url: config.url,
            identity: payload.identity,
            roomName: payload.roomName,
            expiresInSeconds: ttl
        };
    }

    async closeRoom(roomName: string): Promise<void> {
        const config = this.assertConfigured();
        const httpUrl = config.url
            .replace(/^wss:\/\//i, "https://")
            .replace(/^ws:\/\//i, "http://");

        const client = this.roomClientFactory(
            httpUrl,
            config.apiKey,
            config.apiSecret
        );

        try {
            await client.deleteRoom(roomName);
        } catch (error: unknown) {
            const status =
                (error as { status?: number; code?: number | string })?.status ??
                (error as { code?: number | string })?.code;
            const message =
                error instanceof Error ? error.message.toLowerCase() : "";

            if (
                status === 404 ||
                status === "not_found" ||
                message.includes("not found") ||
                message.includes("does not exist")
            ) {
                return;
            }

            throw new ServiceUnavailableError(
                "Impossible de fermer la salle LiveKit"
            );
        }
    }

    async removeParticipant(
        roomName: string,
        identity: string
    ): Promise<void> {
        const config = this.assertConfigured();
        const httpUrl = config.url
            .replace(/^wss:\/\//i, "https://")
            .replace(/^ws:\/\//i, "http://");

        const client = this.roomClientFactory(
            httpUrl,
            config.apiKey,
            config.apiSecret
        );

        try {
            await client.removeParticipant(roomName, identity);
        } catch (error: unknown) {
            const status =
                (error as { status?: number; code?: number | string })?.status ??
                (error as { code?: number | string })?.code;
            const message =
                error instanceof Error ? error.message.toLowerCase() : "";

            if (
                status === 404 ||
                status === "not_found" ||
                message.includes("not found") ||
                message.includes("does not exist")
            ) {
                return;
            }

            throw new ServiceUnavailableError(
                "Impossible d'expulser le participant LiveKit"
            );
        }
    }
}
