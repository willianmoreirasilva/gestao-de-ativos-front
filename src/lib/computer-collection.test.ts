import { describe, expect, it } from "vitest";

import type {
    ComputerCollection,
    ComputerCollectionResolved,
} from "@/types/computer-collection";

import {
    appendNoteLines,
    buildCollectionDiff,
    buildCollectionFill,
    collectionNoteLines,
    formatCollectedDisk,
    formatCollectionText,
    isViaCollection,
    parseCollectionText,
} from "./computer-collection";

const collection: ComputerCollection = {
    formato: "netmanager-coleta",
    versao: 1,
    coletadoEm: "2026-12-16T16:26:43.9038341-04:00",
    hostname: "DESKTOP-DECPTNO",
    processador: "Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz",
    memoriaGB: 16,
    sistema: {
        nome: "Microsoft Windows 10 Education",
        versao: "22H2",
        build: "19045",
    },
    discos: [
        { tipo: "SSD", tamanhoGB: 250.06, sistema: true },
        { tipo: "SSD", tamanhoGB: 120.03, sistema: false },
    ],
    placas: [
        {
            nome: "Realtek PCIe GbE Family Controller",
            ipv4: "10.172.254.111",
            mac: "40:B0:76:9E:D7:27",
            dhcp: false,
            gateway: true,
        },
    ],
};

const resolved: ComputerCollectionResolved = {
    hostname: "DESKTOP-DECPTNO",
    hostnameDuplicates: [],
    suggestedCard: 0,
    cards: [
        {
            ...collection.placas[0],
            ip: { state: "available", message: null },
            duplicate: null,
        },
    ],
    memory: { suggested: "16GB", collected: "16 GB" },
    processor: {
        suggested: { id: "p1", name: "Intel Core i5" },
        collected: "Intel Core i5-7400",
    },
    operatingSystem: {
        suggested: { id: "o1", name: "Windows 10 Education" },
        collected: "Microsoft Windows 10 Education 22H2 (build 19045)",
    },
    disk: {
        suggested: { id: "d1", name: "250GB SSD" },
        collected: "SSD 250 GB",
    },
};

describe("parseCollectionText", () => {
    it("aceita o JSON do script (inclusive com BOM)", () => {
        const r = parseCollectionText(`﻿${JSON.stringify(collection)}`);
        expect(r.ok).toBe(true);
    });

    it.each([
        ["", "Cole o JSON"],
        ["isto não é json", "não é um JSON válido"],
        ['{"a":1}', "não é uma coleta do NetManager"],
        ["[1,2]", "não é uma coleta do NetManager"],
        [
            '{"formato":"netmanager-coleta","versao":2}',
            "Versão da coleta não suportada",
        ],
    ])("recusa %j", (text, message) => {
        const r = parseCollectionText(text);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.error).toContain(message);
    });
});

describe("notes: só acrescenta", () => {
    it("notes vazias recebem as linhas", () => {
        expect(appendNoteLines("", ["A", "B"])).toBe("A\nB");
        expect(appendNoteLines(null, ["A"])).toBe("A");
    });

    it("mantém o texto existente e acrescenta no fim", () => {
        expect(appendNoteLines("Máquina da sala 2", ["CPU coletada: X"])).toBe(
            "Máquina da sala 2\nCPU coletada: X",
        );
        expect(appendNoteLines("Texto\n\n", ["L"])).toBe("Texto\nL");
    });

    it("não repete linha idêntica (importar duas vezes)", () => {
        const once = appendNoteLines("", ["CPU coletada: X"]);
        expect(appendNoteLines(once, ["CPU coletada: X"])).toBe(once);
        expect(
            appendNoteLines("a\r\nCPU coletada: X", ["CPU coletada: X"]),
        ).toBe("a\r\nCPU coletada: X");
    });

    it("CPU trocada: acrescenta a nova e mantém a antiga", () => {
        expect(appendNoteLines("CPU coletada: X", ["CPU coletada: Y"])).toBe(
            "CPU coletada: X\nCPU coletada: Y",
        );
    });
});

describe("collectionNoteLines (CPU e discos adicionais)", () => {
    it("CPU e os discos que não são o do sistema", () => {
        expect(collectionNoteLines(collection, resolved)).toEqual([
            "CPU coletada: Intel Core i5-7400",
            "Disco adicional coletado: SSD 120 GB",
        ]);
    });

    it("um disco só (o do sistema): só a CPU", () => {
        const one = { ...collection, discos: [collection.discos[0]] };
        expect(collectionNoteLines(one, resolved)).toEqual([
            "CPU coletada: Intel Core i5-7400",
        ]);
    });

    it("sem disco do sistema marcado, todos entram como 'Disco coletado'", () => {
        const none = {
            ...collection,
            discos: [
                { tipo: "HDD" as const, tamanhoGB: 1000.2, sistema: false },
            ],
        };
        expect(collectionNoteLines(none, resolved)).toContain(
            "Disco coletado: HDD 1 TB",
        );
    });

    it("formata os discos como o back", () => {
        expect(formatCollectedDisk({ tipo: "NVME", tamanhoGB: 512.1 })).toBe(
            "NVMe M.2 512 GB",
        );
        expect(formatCollectedDisk({ tipo: "HDD", tamanhoGB: 2000.4 })).toBe(
            "HDD 2 TB",
        );
        expect(
            formatCollectedDisk({ tipo: "DESCONHECIDO", tamanhoGB: 100 }),
        ).toBe("tipo desconhecido 100 GB");
    });
});

describe("buildCollectionFill", () => {
    it("preenche os campos sugeridos, o IP livre e as notes", () => {
        const fill = buildCollectionFill(collection, resolved, 0, "");
        expect(fill.values).toEqual({
            hostname: "DESKTOP-DECPTNO",
            osId: "o1",
            processorId: "p1",
            memory: "16GB",
            diskId: "d1",
            mac: "40:B0:76:9E:D7:27",
            notes: "CPU coletada: Intel Core i5-7400\nDisco adicional coletado: SSD 120 GB",
        });
        expect(fill.ip).toBe("10.172.254.111");
        expect(fill.warnings).toEqual([]);
        expect(fill.filled).toContain("notes");
    });

    it("importar de novo não repete as notes nem as marca como preenchidas", () => {
        const first = buildCollectionFill(collection, resolved, 0, "");
        const again = buildCollectionFill(
            collection,
            resolved,
            0,
            first.values.notes,
        );
        expect(again.values).not.toHaveProperty("notes");
        expect(again.filled).not.toContain("notes");
    });

    it("avisa MAC e hostname duplicados (com e sem permissão para ver o ativo)", () => {
        const dup = {
            ...resolved,
            hostnameDuplicates: [
                {
                    assetId: "a",
                    patrimony: "12345",
                    hostname: "DESKTOP-DECPTNO",
                },
            ],
            cards: [
                {
                    ...resolved.cards[0],
                    duplicate: {
                        assetId: null,
                        patrimony: null,
                        hostname: null,
                    },
                },
            ],
        };
        const texts = buildCollectionFill(collection, dup, 0, "").warnings.map(
            (w) => w.text,
        );
        expect(
            texts.some(
                (t) =>
                    t.includes("hostname DESKTOP-DECPTNO") &&
                    t.includes("patrimônio 12345"),
            ),
        ).toBe(true);
        expect(
            texts.some(
                (t) =>
                    t.includes("O MAC 40:B0:76:9E:D7:27") &&
                    t.includes("sem permissão"),
            ),
        ).toBe(true);
    });

    it("IP indisponível não é preenchido e vira aviso com a mensagem do back", () => {
        const busy = {
            ...resolved,
            cards: [
                {
                    ...resolved.cards[0],
                    ip: { state: "in_use" as const, message: "IP em uso." },
                },
            ],
        };
        const fill = buildCollectionFill(collection, busy, 0, "");
        expect(fill.ip).toBeNull();
        expect(fill.warnings[0].text).toContain("IP em uso.");
    });

    it("sem correspondência no catálogo: não toca o campo e avisa o texto coletado", () => {
        const none = {
            ...resolved,
            processor: { suggested: null, collected: "Intel N100" },
            operatingSystem: { suggested: null, collected: "Linux X" },
            memory: { suggested: null, collected: "15,9 GB" },
            disk: { suggested: null, collected: "SSD 200 GB" },
        };
        const fill = buildCollectionFill(collection, none, 0, "");
        expect(fill.values).not.toHaveProperty("processorId");
        expect(fill.values).not.toHaveProperty("osId");
        expect(fill.values).not.toHaveProperty("memory");
        expect(fill.values).not.toHaveProperty("diskId");
        const all = fill.warnings.map((w) => w.text).join("\n");
        for (const part of ["Intel N100", "Linux X", "15,9 GB", "SSD 200 GB"]) {
            expect(all).toContain(part);
        }
        // o modelo da CPU vai para as notes mesmo sem correspondência
        expect(fill.values.notes).toContain("CPU coletada: Intel N100");
    });

    it("sem placa: não mexe em IP e MAC", () => {
        const fill = buildCollectionFill(
            collection,
            { ...resolved, cards: [], suggestedCard: null },
            null,
            "",
        );
        expect(fill.ip).toBeNull();
        expect(fill.values).not.toHaveProperty("mac");
        expect(fill.warnings[0].text).toContain("Nenhuma placa");
    });

    it("DHCP gera aviso informativo", () => {
        const dhcp = {
            ...resolved,
            cards: [{ ...resolved.cards[0], dhcp: true }],
        };
        const w = buildCollectionFill(collection, dhcp, 0, "").warnings;
        expect(w).toEqual([expect.objectContaining({ level: "info" })]);
    });
});

describe("isViaCollection", () => {
    it("só com details.source = coleta", () => {
        expect(isViaCollection({ source: "coleta", after: {} })).toBe(true);
        expect(isViaCollection({ source: "outro" })).toBe(false);
        expect(isViaCollection({})).toBe(false);
        expect(isViaCollection(null)).toBe(false);
        expect(isViaCollection(undefined)).toBe(false);
    });
});

describe("formatCollectionText", () => {
    it("indenta um JSON válido (inclusive com BOM) sem mudar o conteúdo", () => {
        const compact = JSON.stringify(collection);
        const pretty = formatCollectionText(`\uFEFF${compact}`);
        expect(pretty).toContain("\n  ");
        expect(JSON.parse(pretty as string)).toEqual(collection);
    });

    it("devolve null para texto que não é um objeto JSON", () => {
        expect(formatCollectionText("não é json")).toBeNull();
        expect(formatCollectionText("[1,2]")).toBeNull();
        expect(formatCollectionText('"texto"')).toBeNull();
        expect(formatCollectionText("")).toBeNull();
    });
});

describe("buildCollectionDiff (edição)", () => {
    const same = {
        hostname: { value: "desktop-decptno", label: "desktop-decptno" },
        osId: { value: "o1", label: "Windows 10 Education" },
        processorId: { value: "p1", label: "Intel Core i5" },
        memory: { value: "16GB", label: "16GB" },
        diskId: { value: "d1", label: "250GB SSD" },
        mac: { value: "40-b0-76-9e-d7-27", label: "40-b0-76-9e-d7-27" },
        notes: {
            value: "CPU coletada: Intel Core i5-7400\nDisco adicional coletado: SSD 120 GB",
            label: "texto existente",
        },
    };
    const row = (diff: ReturnType<typeof buildCollectionDiff>, f: string) =>
        diff.rows.find((r) => r.field === f)!;

    it("nada mudou: nenhuma linha vem marcada (hostname e MAC sem diferenciar caixa e separador)", () => {
        const diff = buildCollectionDiff(collection, resolved, 0, same);
        expect(diff.rows.filter((r) => r.changed)).toEqual([]);
    });

    it("marca só o que mudou e traz o valor a gravar", () => {
        const diff = buildCollectionDiff(collection, resolved, 0, {
            ...same,
            memory: { value: "8GB", label: "8GB" },
            diskId: { value: "", label: "—" },
        });
        expect(
            diff.rows.filter((r) => r.changed).map((r) => [r.field, r.value]),
        ).toEqual([
            ["memory", "16GB"],
            ["diskId", "d1"],
        ]);
        expect(row(diff, "memory").current).toBe("8GB");
    });

    it("CPU e discos extras são uma linha à parte e só acrescentam", () => {
        const diff = buildCollectionDiff(collection, resolved, 0, {
            ...same,
            notes: { value: "Sala 2", label: "texto existente" },
        });
        const notes = row(diff, "notes");
        expect(notes.changed).toBe(true);
        expect(notes.value).toBe(
            "Sala 2\nCPU coletada: Intel Core i5-7400\nDisco adicional coletado: SSD 120 GB",
        );
    });

    it("sem correspondência no catálogo: mostra o texto coletado e não permite aplicar", () => {
        const diff = buildCollectionDiff(
            collection,
            {
                ...resolved,
                processor: { suggested: null, collected: "Intel N100" },
            },
            0,
            same,
        );
        const cpu = row(diff, "processorId");
        expect(cpu.value).toBeNull();
        expect(cpu.changed).toBe(false);
        expect(cpu.collected).toContain("Intel N100");
    });

    it("sem placa não há linha de MAC; não fala de IP", () => {
        const diff = buildCollectionDiff(
            collection,
            {
                ...resolved,
                cards: [
                    {
                        ...resolved.cards[0],
                        ip: { state: "in_use", message: "indisponível" },
                        dhcp: true,
                    },
                ],
            },
            0,
            same,
        );
        expect(diff.warnings.some((w) => w.text.includes("IP"))).toBe(false);
        const none = buildCollectionDiff(
            collection,
            { ...resolved, cards: [] },
            null,
            same,
        );
        expect(none.rows.some((r) => r.field === "mac")).toBe(false);
    });
});
