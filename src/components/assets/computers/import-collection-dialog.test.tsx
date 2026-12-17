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

    it("tem link para o passo a passo, em outra aba", () => {
        setup();
        const link = screen.getByText(
            /Passo a passo completo/,
        ) as HTMLAnchorElement;
        expect(link.getAttribute("href")).toBe("/assets/computers/coleta");
        expect(link.getAttribute("target")).toBe("_blank");
        expect(link.getAttribute("rel")).toContain("noopener");
    });

    it("ao colar um JSON válido, mostra indentado e o confere normalmente", () => {
        setup();
        const area = screen.getByLabelText(
            "JSON da coleta",
        ) as HTMLTextAreaElement;
        fireEvent.paste(area, {
            clipboardData: { getData: () => json },
        });
        expect(area.value).toBe(JSON.stringify(JSON.parse(json), null, 2));
        expect(area.value).toContain("\n");
    });

    it("ao colar texto que não é JSON, deixa o texto como veio", () => {
        setup();
        const area = screen.getByLabelText(
            "JSON da coleta",
        ) as HTMLTextAreaElement;
        fireEvent.paste(area, { clipboardData: { getData: () => "oi" } });
        expect(area.value).toBe("");
    });

    it("o campo do JSON quebra linha e não estica o diálogo", () => {
        setup();
        const area = screen.getByLabelText("JSON da coleta");
        // field-sizing-content (padrão do Textarea) faz o campo crescer com o texto
        for (const cls of [
            "field-sizing-fixed",
            "break-all",
            "whitespace-pre-wrap",
            "overflow-x-hidden",
            "max-h-60",
        ]) {
            expect(area.className).toContain(cls);
        }
        expect(area.className).not.toContain("field-sizing-content");
        const dialog = screen.getByRole("dialog");
        expect(dialog.className).toContain("w-[calc(100vw-2rem)]");
        expect(dialog.className).toContain("overflow-hidden");
    });

    it("o rodapé fica fora da área que rola", () => {
        setup();
        const footer = screen.getByText("Conferir coleta")
            .parentElement as HTMLElement;
        expect(footer.className).toContain("shrink-0");
        const body = screen
            .getByLabelText("JSON da coleta")
            .closest(".overflow-y-auto");
        expect(body).toBeTruthy();
        expect(body?.contains(footer)).toBe(false);
    });

    it("oferece o download dos dois scripts", () => {
        setup();
        const links = (
            screen.getAllByRole("link") as HTMLAnchorElement[]
        ).filter((a) => a.getAttribute("href")?.startsWith("/scripts/"));
        expect(links.map((a) => a.getAttribute("href"))).toEqual([
            "/scripts/coletar.cmd",
            "/scripts/coleta-netmanager.ps1",
        ]);
    });
});
