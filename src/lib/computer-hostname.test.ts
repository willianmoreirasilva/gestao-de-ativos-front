import { describe, expect, it } from "vitest";

import {
    checkHostname,
    checkOrganizationPattern,
    ORGANIZATION_HOSTNAME_EXAMPLES,
    renameCommand,
} from "./computer-hostname";

describe("checkHostname", () => {
    it.each(["TI-0042", "PC1", "a", "ABCDEFGHIJKLMNO", "Sala-2-PC-07"])(
        "aceita %s",
        (name) => {
            expect(checkHostname(name)).toEqual({ valid: true, problems: [] });
        },
    );

    it.each([
        ["", "Digite o novo nome"],
        ["ABCDEFGHIJKLMNOP", "16 caracteres; o máximo é 15"],
        ["PC 01", "Não pode ter espaço"],
        ["PC_01", "Tire: _"],
        ["Computação", "Tire: ç ã"],
        ["-PC", "começar nem terminar com hífen"],
        ["PC-", "começar nem terminar com hífen"],
        ["12345", "só números"],
        ["PC.01", "Tire: ."],
    ])("recusa %j", (name, message) => {
        const r = checkHostname(name);
        expect(r.valid).toBe(false);
        expect(r.problems.join("\n")).toContain(message);
    });

    it("lista todos os problemas de uma vez", () => {
        const r = checkHostname("meu pc novo muito grande!");
        expect(r.problems.length).toBeGreaterThanOrEqual(3);
    });
});

describe("renameCommand", () => {
    it("monta o Rename-Computer com reinício, só para nome válido", () => {
        expect(renameCommand("TI-0042")).toBe(
            'Rename-Computer -NewName "TI-0042" -Restart',
        );
        expect(renameCommand("nome inválido")).toBeNull();
        expect(renameCommand("")).toBeNull();
    });

    it("não usa wmic (removido no Windows 11 24H2)", () => {
        expect(renameCommand("TI-1")).not.toMatch(/wmic/i);
    });
});

describe("padrão da organização (SETOR-IDENTIFICACAO)", () => {
    it("os exemplos da página seguem o padrão e as regras do Windows", () => {
        for (const ex of ORGANIZATION_HOSTNAME_EXAMPLES) {
            expect(checkHostname(ex).valid).toBe(true);
            expect(checkOrganizationPattern(ex)).toEqual([]);
        }
    });

    it.each([
        ["DESKTOP-DECPTNO", []],
        ["di-pcwill", ["Use maiúsculas: DI-PCWILL."]],
        ["PCWILL", ["Falta o hífen"]],
        ["DI-PC-WILL", ["Use um só hífen"]],
        ["", []],
    ])("%j", (name, expected) => {
        const r = checkOrganizationPattern(name);
        expect(r.length).toBe(expected.length);
        expected.forEach((m, i) => expect(r[i]).toContain(m));
    });
});
