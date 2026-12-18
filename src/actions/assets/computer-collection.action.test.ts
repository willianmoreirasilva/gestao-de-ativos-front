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

// Servidor HTTP de verdade, para conferir a URL e o corpo que saem na requisição.
type Received = { method?: string; url?: string; body: string };

let server: Server;
let received: Received;
let reply: { status: number; body: unknown };

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/server-api", () => ({
    getServerApi: async () =>
        axios.create({
            baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
            headers: { "Content-Type": "application/json" },
        }),
}));

import type { ComputerFormValues } from "@/schemas/asset-create.schema";
import type { ComputerCollection } from "@/types/computer-collection";

import { resolveComputerCollectionAction } from "./computer-collection.action";
import {
    createComputerAssetAction,
    updateComputerSpecsAction,
} from "./computers.actions";

beforeAll(async () => {
    server = createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on("data", (chunk: Buffer) => chunks.push(chunk));
        req.on("end", () => {
            received = {
                method: req.method,
                url: req.url,
                body: Buffer.concat(chunks).toString(),
            };
            res.writeHead(reply.status, { "Content-Type": "application/json" });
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
    reply = { status: 200, body: { data: { id: "a1" } } };
});

const form = {
    hostname: "PC-01",
    departmentId: "d1",
    isManualMode: false,
} as ComputerFormValues;

describe("createComputerAssetAction: origem da coleta", () => {
    it('manda source: "coleta" no corpo quando o formulário veio da importação', async () => {
        const result = await createComputerAssetAction(form, {
            source: "coleta",
        });
        expect(result.success).toBe(true);
        expect(received.method).toBe("POST");
        expect(received.url).toBe("/api/assets");
        const body = JSON.parse(received.body);
        expect(body.source).toBe("coleta");
        expect(body.type).toBe("COMPUTER");
        // fica fora de "computer": o back recusa campo extra (.strict())
        expect(body.computer).not.toHaveProperty("source");
    });

    it("sem importação, não manda o campo", async () => {
        await createComputerAssetAction(form);
        expect(JSON.parse(received.body)).not.toHaveProperty("source");
    });
});

describe("updateComputerSpecsAction: origem da coleta", () => {
    it('manda source: "coleta" no topo do corpo do PUT', async () => {
        const result = await updateComputerSpecsAction(
            "a1",
            { memory: "16GB" },
            { source: "coleta" },
        );
        expect(result.success).toBe(true);
        expect(received.method).toBe("PUT");
        expect(received.url).toBe("/api/assets/a1/specs/computer");
        expect(JSON.parse(received.body)).toEqual({
            memory: "16GB",
            source: "coleta",
        });
    });

    it("sem importação, não manda o campo", async () => {
        await updateComputerSpecsAction("a1", { memory: "16GB" });
        expect(JSON.parse(received.body)).toEqual({ memory: "16GB" });
    });
});

describe("resolveComputerCollectionAction", () => {
    const collection = {
        formato: "netmanager-coleta",
        versao: 1,
    } as ComputerCollection;

    it("posta a coleta na rota resolve e devolve data", async () => {
        reply = { status: 200, body: { data: { hostname: "PC-01" } } };
        const result = await resolveComputerCollectionAction(collection);
        expect(received.method).toBe("POST");
        expect(received.url).toBe("/api/computers/collection/resolve");
        expect(JSON.parse(received.body)).toEqual(collection);
        expect(result).toEqual({ success: true, data: { hostname: "PC-01" } });
    });

    it("manda assetId como parâmetro (edição)", async () => {
        reply = { status: 200, body: { data: {} } };
        await resolveComputerCollectionAction(collection, "abc");
        expect(received.url).toBe(
            "/api/computers/collection/resolve?assetId=abc",
        );
    });

    it("devolve o erro do back sem lançar", async () => {
        reply = { status: 400, body: { message: "Campo não reconhecido: x." } };
        const result = await resolveComputerCollectionAction(collection);
        expect(result.success).toBe(false);
        expect(result.error).toBeTruthy();
    });
});
