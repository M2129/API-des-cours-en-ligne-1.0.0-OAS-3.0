import jwt from "jsonwebtoken";
import { describe, expect, it, vi } from "vitest";
import { ServiceUnavailableError } from "../../shared/errors.js";
import { LiveKitService } from "./livekit.service.js";

describe("LiveKitService", () => {
    const validConfig = () => ({
        url: "wss://test.livekit.cloud",
        apiKey: "devkey",
        apiSecret: "secret_key_for_unit_tests_only_1234567890"
    });

    it("lève ServiceUnavailableError (503) si les identifiants LiveKit ne sont pas configurés", async () => {
        const service = new LiveKitService(() => ({
            url: "",
            apiKey: "",
            apiSecret: ""
        }));

        expect(() => service.assertConfigured()).toThrow(ServiceUnavailableError);
        await expect(
            service.buildParticipantToken({
                roomName: "room-1",
                identity: "user-1",
                name: "Test",
                role: "LEARNER"
            })
        ).rejects.toThrow(ServiceUnavailableError);
        await expect(service.closeRoom("room-1")).rejects.toThrow(
            ServiceUnavailableError
        );
    });

    it("génère un jeton TEACHER_OWNER avec publication autorisée, roomAdmin=false et TTL 2h", async () => {
        const service = new LiveKitService(validConfig);
        const result = await service.buildParticipantToken({
            roomName: "course-1-uuid",
            identity: "user-10-teacher",
            name: "Aly Niang",
            role: "TEACHER_OWNER"
        });

        expect(result.url).toBe("wss://test.livekit.cloud");
        expect(result.identity).toBe("user-10-teacher");
        expect(result.roomName).toBe("course-1-uuid");
        expect(result.expiresInSeconds).toBe(7200);

        const decoded = jwt.verify(
            result.token,
            validConfig().apiSecret
        ) as jwt.JwtPayload & {
            video?: Record<string, unknown>;
        };
        expect(decoded.sub).toBe("user-10-teacher");
        expect((decoded.exp ?? 0) - (decoded.nbf ?? 0)).toBe(7200);
        expect(decoded.video).toMatchObject({
            roomJoin: true,
            room: "course-1-uuid",
            canPublish: true,
            canSubscribe: true,
            canPublishData: true,
            roomAdmin: false
        });
    });

    it("génère un jeton LEARNER avec publication autorisée et roomAdmin=false", async () => {
        const service = new LiveKitService(validConfig);
        const result = await service.buildParticipantToken({
            roomName: "course-1-uuid",
            identity: "user-20-learner",
            name: "Rose Diallo",
            role: "LEARNER"
        });

        const decoded = jwt.verify(
            result.token,
            validConfig().apiSecret
        ) as jwt.JwtPayload & {
            video?: Record<string, unknown>;
        };
        expect(decoded.video).toMatchObject({
            roomJoin: true,
            room: "course-1-uuid",
            canPublish: true,
            canSubscribe: true,
            canPublishData: true,
            roomAdmin: false
        });
    });

    it("génère un jeton ADMIN en observation seule (canPublish=false, canPublishData=false, roomAdmin=false)", async () => {
        const service = new LiveKitService(validConfig);
        const result = await service.buildParticipantToken({
            roomName: "course-1-uuid",
            identity: "user-1-admin",
            name: "Mamadou Dieye",
            role: "ADMIN"
        });

        const decoded = jwt.verify(
            result.token,
            validConfig().apiSecret
        ) as jwt.JwtPayload & {
            video?: Record<string, unknown>;
        };
        expect(decoded.video).toMatchObject({
            roomJoin: true,
            room: "course-1-uuid",
            canPublish: false,
            canSubscribe: true,
            canPublishData: false,
            roomAdmin: false
        });
    });

    it("closeRoom convertit wss:// en https:// et appelle deleteRoom", async () => {
        const deleteRoom = vi.fn().mockResolvedValue(undefined);
        const removeParticipant = vi.fn().mockResolvedValue(undefined);
        const factory = vi.fn().mockReturnValue({ deleteRoom, removeParticipant });
        const service = new LiveKitService(validConfig, factory);

        await service.closeRoom("course-1-uuid");

        expect(factory).toHaveBeenCalledWith(
            "https://test.livekit.cloud",
            "devkey",
            validConfig().apiSecret
        );
        expect(deleteRoom).toHaveBeenCalledWith("course-1-uuid");
    });

    it("génère un jeton GUEST avec canPublish=true, canSubscribe=true, canPublishData=true, roomAdmin=false et metadata", async () => {
        const service = new LiveKitService(validConfig);
        const result = await service.buildParticipantToken({
            roomName: "course-1-uuid",
            identity: "guest-req-1",
            name: "Invité 1",
            metadata: JSON.stringify({ role: "GUEST" }),
            role: "GUEST",
            ttlSeconds: 1800
        });

        expect(result.expiresInSeconds).toBe(1800);
        const decoded = jwt.verify(
            result.token,
            validConfig().apiSecret
        ) as jwt.JwtPayload & {
            metadata?: string;
            video?: Record<string, unknown>;
        };
        expect(decoded.sub).toBe("guest-req-1");
        expect(decoded.name).toBe("Invité 1");
        expect(decoded.metadata).toBe('{"role":"GUEST"}');
        expect((decoded.exp ?? 0) - (decoded.nbf ?? 0)).toBe(1800);
        expect(decoded.video).toMatchObject({
            roomJoin: true,
            room: "course-1-uuid",
            canPublish: true,
            canSubscribe: true,
            canPublishData: true,
            roomAdmin: false
        });
    });

    it("removeParticipant appelle client.removeParticipant et ignore 404 si déjà déconnecté", async () => {
        const removeParticipant = vi.fn().mockResolvedValue(undefined);
        const service = new LiveKitService(validConfig, () => ({
            deleteRoom: vi.fn(),
            removeParticipant
        }));

        await service.removeParticipant("course-1-uuid", "guest-req-1");
        expect(removeParticipant).toHaveBeenCalledWith("course-1-uuid", "guest-req-1");

        const serviceNotFound = new LiveKitService(validConfig, () => ({
            deleteRoom: vi.fn(),
            removeParticipant: vi
                .fn()
                .mockRejectedValue(Object.assign(new Error("Participant does not exist"), { status: 404 }))
        }));
        await expect(
            serviceNotFound.removeParticipant("course-1-uuid", "guest-req-1")
        ).resolves.toBeUndefined();
    });

    it("closeRoom ignore une erreur 404 (room absente) et lève 503 sur erreur réseau", async () => {
        const deleteRoomNotFound = vi
            .fn()
            .mockRejectedValue(Object.assign(new Error("Room not found"), { status: 404 }));
        const serviceNotFound = new LiveKitService(validConfig, () => ({
            deleteRoom: deleteRoomNotFound,
            removeParticipant: vi.fn()
        }));
        await expect(serviceNotFound.closeRoom("room-x")).resolves.toBeUndefined();

        const deleteRoomFail = vi
            .fn()
            .mockRejectedValue(new Error("ECONNREFUSED"));
        const serviceFail = new LiveKitService(validConfig, () => ({
            deleteRoom: deleteRoomFail,
            removeParticipant: vi.fn()
        }));
        await expect(serviceFail.closeRoom("room-x")).rejects.toThrow(
            ServiceUnavailableError
        );
    });
});
