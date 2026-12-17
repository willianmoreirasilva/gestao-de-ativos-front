import { describe, expect, it } from "vitest";

import { checkHostname, renameCommand } from "./computer-hostname";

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
