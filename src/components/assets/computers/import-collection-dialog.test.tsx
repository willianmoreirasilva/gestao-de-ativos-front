// @vitest-environment jsdom
import {
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const resolveMock = vi.fn();
vi.mock("@/actions/assets/computer-collection.action", () => ({
    resolveComputerCollectionAction: (...args: unknown[]) =>
        resolveMock(...args),
}));

import { ImportCollectionDialog } from "./import-collection-dialog";

afterEach(() => {
    cleanup();
    resolveMock.mockReset();
});

const json = JSON.stringify({
    formato: "netmanager-coleta",
    versao: 1,
    hostname: "PC-01",
    discos: [{ tipo: "SSD", tamanhoGB: 200, sistema: true }],
    placas: [],
});

const resolved = {
    hostname: "PC-01",
    hostnameDuplicates: [],
    suggestedCard: 1,
    cards: [
        {
            nome: "Wi-Fi",
            ipv4: "10.0.0.9",
            mac: "AA:AA:AA:AA:AA:01",
            dhcp: true,
            gateway: false,
            ip: { state: "available", message: null },
            duplicate: null,
        },
        {
            nome: "Ethernet",
            ipv4: "10.0.0.10",
            mac: "AA:AA:AA:AA:AA:02",
            dhcp: false,
            gateway: true,
            ip: { state: "available", message: null },
            duplicate: null,
        },
    ],
    memory: { suggested: "16GB", collected: "16 GB" },
    processor: {
        suggested: { id: "p", name: "Intel Core i5" },
        collected: "Intel Core i5-7400",
    },
    operatingSystem: {
        suggested: { id: "o", name: "Windows 10 Education" },
        collected: "x",
    },
    disk: { suggested: null, collected: "SSD 200 GB" },
};

function setup() {
    const onApply = vi.fn();
    render(
        <ImportCollectionDialog
            open
            onOpenChange={() => {}}
            onApply={onApply}
        />,
    );
    return onApply;
}

describe("ImportCollectionDialog", () => {
    it("JSON inválido mostra o erro e não chama o back", () => {
        setup();
        fireEvent.change(screen.getByLabelText("JSON da coleta"), {
            target: { value: "oi" },
        });
        fireEvent.click(screen.getByText("Conferir coleta"));
        expect(screen.getByRole("alert").textContent).toContain(
            "não é um JSON válido",
        );
        expect(resolveMock).not.toHaveBeenCalled();
    });

    it("mostra o resumo e os avisos, e aplica com a placa sugerida", async () => {
        resolveMock.mockResolvedValue({ success: true, data: resolved });
        const onApply = setup();
        fireEvent.change(screen.getByLabelText("JSON da coleta"), {
            target: { value: json },
        });
        fireEvent.click(screen.getByText("Conferir coleta"));

        await waitFor(() =>
            expect(screen.getByText("Preencher formulário")).toBeTruthy(),
        );
        // a placa de gateway (índice 1) vem marcada
        const radios = screen.getAllByRole("radio") as HTMLInputElement[];
        expect(radios.map((r) => r.checked)).toEqual([false, true]);
        expect(
            screen.getByRole("list", { name: "Avisos" }).textContent,
        ).toContain("SSD 200 GB");

        fireEvent.click(screen.getByText("Preencher formulário"));
        expect(onApply).toHaveBeenCalledTimes(1);
        expect(onApply.mock.calls[0][0]).toMatchObject({
            cardIndex: 1,
            resolved,
        });
    });

    it("mostra o erro devolvido pelo back", async () => {
        resolveMock.mockResolvedValue({
            success: false,
            error: "Dados inválidos",
        });
        setup();
        fireEvent.change(screen.getByLabelText("JSON da coleta"), {
            target: { value: json },
        });
        fireEvent.click(screen.getByText("Conferir coleta"));
        await waitFor(() =>
            expect(screen.getByRole("alert").textContent).toBe(
                "Dados inválidos",
            ),
        );
    });

    it("oferece o download dos dois scripts", () => {
        setup();
        const links = screen.getAllByRole("link") as HTMLAnchorElement[];
        expect(links.map((a) => a.getAttribute("href"))).toEqual([
            "/scripts/coletar.cmd",
            "/scripts/coleta-netmanager.ps1",
        ]);
    });
});
