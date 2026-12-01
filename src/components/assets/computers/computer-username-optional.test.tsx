// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { updateComputerSpecsAction } from "@/actions/assets/computers.actions";
import { Table, TableBody } from "@/components/ui/table";
import type { AssetItem, ComputerDetails } from "@/types/assets";

import { SystemSpecsEditModal } from "./components/system-specs-edit-modal";
import { ComputerHardwareCard } from "./computer-hardware-card";
import { ComputerRowItem } from "./computer-row-item";

vi.mock("@/actions/assets/computers.actions", () => ({
    updateComputerSpecsAction: vi.fn(),
}));
vi.mock("@/actions/assets/delete-asset.action", () => ({
    deleteAssetAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
    useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeAll(() => {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

const OPTIONS = { processors: [], operatingSystems: [], disks: [] };
const ASSET_ID = "5c65b037-6aa6-4faa-8d17-c79e155fa9bc";

function computer(username: string | null): ComputerDetails {
    return { hostname: "pc-01", username };
}

async function saveWithUsername(initial: string | null, typed: string) {
    vi.mocked(updateComputerSpecsAction).mockResolvedValue({ success: true });
    render(
        <SystemSpecsEditModal
            isOpen
            onClose={vi.fn()}
            assetId={ASSET_ID}
            computer={computer(initial)}
            options={OPTIONS}
        />,
    );
    const input = screen.getByLabelText("Usuário");
    await userEvent.clear(input);
    if (typed) await userEvent.type(input, typed);
    await userEvent.click(
        screen.getByRole("button", { name: /salvar especificações/i }),
    );
    await waitFor(() => expect(updateComputerSpecsAction).toHaveBeenCalled());
    return vi.mocked(updateComputerSpecsAction).mock.calls[0][1];
}

describe("usuário do computador opcional: edição", () => {
    it("salva sem usuário e envia null (não um texto padrão)", async () => {
        const payload = await saveWithUsername("joao", "");

        expect(payload.username).toBeNull();
        expect(screen.queryByText(/obrigatório/i)).toBeNull();
    });

    it("salva com usuário e envia o texto", async () => {
        const payload = await saveWithUsername(null, " maria ");

        expect(payload.username).toBe("maria");
    });

    it("o rótulo não marca o campo como obrigatório", () => {
        render(
            <SystemSpecsEditModal
                isOpen
                onClose={vi.fn()}
                assetId={ASSET_ID}
                computer={computer(null)}
                options={OPTIONS}
            />,
        );

        expect(screen.queryByText("Usuário *")).toBeNull();
        expect(screen.getByText("Hostname *")).toBeTruthy();
    });
});

describe("usuário do computador opcional: exibição", () => {
    it.each([null, ""])("detalhe sem usuário (%j) mostra —", (username) => {
        render(
            <ComputerHardwareCard
                assetId={ASSET_ID}
                computer={computer(username)}
                options={OPTIONS}
            />,
        );

        const label = screen.getByText("Usuário Principal");
        expect(label.parentElement?.textContent).toBe("Usuário Principal—");
        expect(screen.queryByText("Não Vinculado")).toBeNull();
    });

    it("detalhe com usuário mostra o nome", () => {
        render(
            <ComputerHardwareCard
                assetId={ASSET_ID}
                computer={computer("joao")}
                options={OPTIONS}
            />,
        );

        expect(screen.getByText("joao")).toBeTruthy();
    });

    it.each([
        [null, "—"],
        ["joao", "joao"],
    ])("lista: usuário %j mostra %j", (username, shown) => {
        const asset = {
            id: ASSET_ID,
            type: "COMPUTER",
            patrimony: "PAT-1",
            computer: { hostname: "pc-01", username },
        } as unknown as AssetItem;

        render(
            <Table>
                <TableBody>
                    <ComputerRowItem asset={asset} />
                </TableBody>
            </Table>,
        );

        expect(screen.getByText(shown)).toBeTruthy();
        expect(screen.queryByText("Padrão")).toBeNull();
    });
});
