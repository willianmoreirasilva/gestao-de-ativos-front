import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import axios from "axios";
import {
    afterAll,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

// A action fala com um servidor HTTP de verdade (e não com um mock do axios),
// para conferir o Content-Type e o corpo que realmente saem na requisição.
type Received = {
    method?: string;
    url?: string;
    contentType?: string;
    body: string;
};

let server: Server;
let received: Received;
let reply: { status: number; body: unknown };

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/server-api", () => ({
    getServerApi: async () =>
        axios.create({
            baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
            // Igual ao getServerApi real
            headers: { "Content-Type": "application/json" },
        }),
}));

import {
    deactivateUserAction,
    deleteUserAction,
    reactivateUserAction,
    requestPasswordResetAction,
} from "./users";

beforeAll(async () => {
    server = createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on("data", (chunk: Buffer) => chunks.push(chunk));
        req.on("end", () => {
            received = {
                method: req.method,
                url: req.url,
                contentType: req.headers["content-type"],
                body: Buffer.concat(chunks).toString(),
            };
            res.writeHead(reply.status, {
                "Content-Type": "application/json",
            });
            res.end(JSON.stringify(reply.body));
        });
    });
    await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
    );
});

afterAll(() => {
    server.close();
});

beforeEach(() => {
    reply = { status: 200, body: { message: "ok" } };
});

describe("ações de usuário sem corpo", () => {
    // O back (Fastify) responde 415 a application/x-www-form-urlencoded e 400
    // a application/json vazio: a requisição não pode levar Content-Type.
    const cases = [
        {
            name: "requestPasswordResetAction",
            run: () => requestPasswordResetAction("u1"),
            method: "POST",
            url: "/api/users/u1/reset-password",
        },
        {
            name: "reactivateUserAction",
            run: () => reactivateUserAction("u1"),
            method: "PATCH",
            url: "/api/users/u1/reactivate",
        },
        {
            name: "deactivateUserAction",
            run: () => deactivateUserAction("u1"),
            method: "DELETE",
            url: "/api/users/u1",
        },
        {
            name: "deleteUserAction",
            run: () => deleteUserAction("u1"),
            method: "DELETE",
            url: "/api/users/u1/permanent",
        },
    ];

    it.each(cases)(
        "$name envia $method sem Content-Type e sem corpo",
        async ({ run, method, url }) => {
            const result = await run();

            expect(result.success).toBe(true);
            expect(received.method).toBe(method);
            expect(received.url).toBe(url);
            expect(received.contentType).toBeUndefined();
            expect(received.body).toBe("");
        },
    );
});

describe("requestPasswordResetAction: erros", () => {
    it("traduz 415 (Unsupported Media Type) para português", async () => {
        reply = { status: 415, body: { error: "Unsupported Media Type" } };

        const result = await requestPasswordResetAction("u1");

        expect(result.success).toBe(false);
        if (result.success) return;
        expect(result.error).not.toMatch(/unsupported/i);
        expect(result.error).toContain("servidor recusou");
    });

    it("mostra o erro de SMTP em português vindo do back (503)", async () => {
        reply = {
            status: 503,
            body: { error: "Não foi possível enviar o e-mail de redefinição." },
        };

        const result = await requestPasswordResetAction("u1");

        expect(result).toEqual({
            success: false,
            error: "Não foi possível enviar o e-mail de redefinição.",
        });
    });
});
