// @vitest-environment jsdom
import { existsSync } from "node:fs";
import { join } from "node:path";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import ComputerCollectionHelpPage from "./page";

afterEach(cleanup);

describe("página de ajuda: Coleta de computador", () => {
    it("tem os 4 passos e a seção de problemas", () => {
        render(<ComputerCollectionHelpPage />);
        for (const n of [1, 2, 3, 4]) {
            expect(document.getElementById(`passo-${n}`)).toBeTruthy();
        }
        expect(
            screen.getByRole("heading", { name: "Deu algum problema?" }),
        ).toBeTruthy();
        for (const trecho of [
            "bloqueou o arquivo",
            "powershell não é reconhecido",
            "IP está em uso",
            "MAC ou hostname já cadastrado",
        ]) {
            expect(screen.getByText(new RegExp(trecho))).toBeTruthy();
        }
    });

    it("os links de download apontam para scripts que existem em public/", () => {
        render(<ComputerCollectionHelpPage />);
        const hrefs = (screen.getAllByRole("link") as HTMLAnchorElement[])
            .map((a) => a.getAttribute("href") ?? "")
            .filter((href) => href.startsWith("/scripts/"));
        expect(hrefs.sort()).toEqual([
            "/scripts/coleta-netmanager.ps1",
            "/scripts/coletar.cmd",
        ]);
        for (const href of hrefs) {
            expect(existsSync(join(process.cwd(), "public", href))).toBe(true);
        }
    });

    it("avisa para reiniciar antes de coletar e mostra as regras do nome", () => {
        render(<ComputerCollectionHelpPage />);
        expect(screen.getByText(/Reinicie antes de coletar/)).toBeTruthy();
        expect(screen.getByText(/até 15 caracteres/)).toBeTruthy();
        expect(screen.queryByText(/ainda não definido/)).toBeNull();
    });

    it("mostra o padrão SETOR-IDENTIFICACAO com os exemplos", () => {
        const { container } = render(<ComputerCollectionHelpPage />);
        expect(container.textContent).toContain("SETOR-IDENTIFICACAO");
        for (const ex of [
            "DI-PCWILL",
            "SECEAD-BALCAO01",
            "SEC-MARIA",
            "FINEAD-ANA",
        ])
            expect(container.textContent).toContain(ex);
    });

    it("não manda usar wmic", () => {
        const { container } = render(<ComputerCollectionHelpPage />);
        expect(container.textContent).not.toMatch(/wmic/i);
    });

    it("o verificador de nome mostra os problemas e o comando", () => {
        render(<ComputerCollectionHelpPage />);
        const input = screen.getByLabelText("Conferir o nome novo");

        fireEvent.change(input, { target: { value: "meu pc" } });
        expect(screen.getByText(/Não pode ter espaço/)).toBeTruthy();
        expect(screen.queryByText(/Rename-Computer/)).toBeNull();

        fireEvent.change(input, { target: { value: "TI-0042" } });
        expect(screen.getByText(/Nome válido/)).toBeTruthy();
        expect(
            screen.getByText('Rename-Computer -NewName "TI-0042" -Restart'),
        ).toBeTruthy();
    });
});

describe("verificador de nome: padrão da organização", () => {
    it("nome válido no Windows mas fora do padrão só avisa (o comando continua)", () => {
        render(<ComputerCollectionHelpPage />);
        const input = screen.getByLabelText("Conferir o nome novo");
        fireEvent.change(input, { target: { value: "pcwill" } });
        expect(screen.getByText(/Falta o hífen/)).toBeTruthy();
        expect(screen.getByText(/Use maiúsculas: PCWILL/)).toBeTruthy();
        expect(screen.getByText(/Rename-Computer/)).toBeTruthy();
        fireEvent.change(input, { target: { value: "DI-PCWILL" } });
        expect(screen.getByText(/Está no padrão da organização/)).toBeTruthy();
    });
});
