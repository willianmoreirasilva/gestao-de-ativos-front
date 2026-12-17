import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Os scripts rodam no Windows: o PowerShell 5.1 lê .ps1 sem BOM como ANSI
// (estraga os acentos) e o cmd.exe exige CRLF. O Git não impõe o BOM, então
// este teste trava o formato dos arquivos.
const DIR = join(process.cwd(), "public", "scripts");
const ps1 = readFileSync(join(DIR, "coleta-netmanager.ps1"));
const cmd = readFileSync(join(DIR, "coletar.cmd"));

function hasBareLf(buffer: Buffer): boolean {
    for (let i = 0; i < buffer.length; i++) {
        if (buffer[i] === 0x0a && buffer[i - 1] !== 0x0d) return true;
    }
    return false;
}

describe("scripts de coleta (public/scripts)", () => {
    it("coleta-netmanager.ps1: UTF-8 com BOM e só CRLF", () => {
        expect([...ps1.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
        expect(hasBareLf(ps1)).toBe(false);
        // Decodificável como UTF-8 e com os acentos intactos
        const text = ps1.subarray(3).toString("utf8");
        expect(text).not.toContain("�");
        expect(text).toContain("Não foi possível");
    });

    it("coletar.cmd: ASCII puro e só CRLF", () => {
        expect(cmd.every((byte) => byte < 0x80)).toBe(true);
        expect(hasBareLf(cmd)).toBe(false);
    });

    it("coletar.cmd chama o .ps1 irmão sem exigir administrador", () => {
        const text = cmd.toString("ascii");
        expect(text).toContain("-ExecutionPolicy Bypass");
        expect(text).toContain("coleta-netmanager.ps1");
        expect(text).toContain("-NoProfile");
    });

    it("coletar.cmd chama o PowerShell pelo caminho completo, sem depender do PATH", () => {
        // Em uma máquina real o PATH não tinha a pasta do PowerShell e o
        // comando "powershell" falhou com "não é reconhecido".
        const text = cmd.toString("ascii");
        expect(text).toContain(
            '"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"',
        );
        const comandos = text
            .split(/\r\n/)
            .filter((linha) => /powershell/i.test(linha) && !/^\s*rem\b/i.test(linha));
        expect(comandos).toHaveLength(1);
        expect(comandos[0]).toMatch(/^"%SystemRoot%\\System32\\/);
    });

    it("o .ps1 não conecta em rede nem pede elevação", () => {
        const text = ps1.subarray(3).toString("utf8");
        expect(text).not.toMatch(
            /Invoke-WebRequest|Invoke-RestMethod|Start-BitsTransfer|System\.Net|Test-Connection|RunAs|#requires\s+-RunAsAdministrator/i,
        );
    });

    it("o texto gerado usa os campos que o back valida (computer-collection.validator)", () => {
        const text = ps1.subarray(3).toString("utf8");
        for (const key of [
            "formato",
            "versao",
            "coletadoEm",
            "hostname",
            "processador",
            "memoriaGB",
            "sistema",
            "discos",
            "placas",
            "tamanhoGB",
            "ipv4",
            "dhcp",
            "gateway",
        ]) {
            expect(text).toMatch(new RegExp(`\\b${key}\\s*=`));
        }
        expect(text).toContain("'netmanager-coleta'");
        expect(text).toContain("$FormatoVersao = 1");
        for (const tipo of ["'SSD'", "'HDD'", "'NVME'", "'DESCONHECIDO'"]) {
            expect(text).toContain(tipo);
        }
    });
});
