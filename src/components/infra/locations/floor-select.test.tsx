// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { FloorSelect } from "./floor-select";

// O Select do Radix usa APIs que o jsdom não tem
beforeAll(() => {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.releasePointerCapture = () => {};
    Element.prototype.scrollIntoView = () => {};
});

afterEach(cleanup);

function renderSelect(defaultValue?: string | null) {
    const { container } = render(
        <form>
            <FloorSelect id="floor" name="floor" defaultValue={defaultValue} />
        </form>,
    );
    const form = container.querySelector("form")!;
    return () => new FormData(form).get("floor");
}

describe("FloorSelect", () => {
    it.each([
        [undefined, "", "Não informado"],
        ["N/A", "", "Não informado"],
        ["2", "2", "2º Andar"],
        ["3º andar", "3", "3º Andar"],
        ["terreo", "Térreo", "Térreo"],
    ])("valor gravado %j: envia %j e mostra %j", (stored, sent, shown) => {
        const floorValue = renderSelect(stored);

        expect(floorValue()).toBe(sent);
        expect(screen.getByRole("combobox").textContent).toBe(shown);
    });

    it("valor fora da lista continua como está", () => {
        const floorValue = renderSelect("Mezanino");

        expect(floorValue()).toBe("Mezanino");
        expect(screen.getByRole("combobox").textContent).toBe(
            "Mezanino (valor atual)",
        );
    });

    it("valor fora da lista pode ser trocado por uma opção", async () => {
        const floorValue = renderSelect("2 ANDAR2");

        await userEvent.click(screen.getByRole("combobox"));
        await userEvent.click(screen.getByRole("option", { name: "Térreo" }));

        expect(floorValue()).toBe("Térreo");
    });

    it("lista as opções e permite voltar para 'Não informado'", async () => {
        const floorValue = renderSelect("5");

        await userEvent.click(screen.getByRole("combobox"));
        expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(
            [
                "Não informado",
                "Subsolo",
                "Térreo",
                ...Array.from({ length: 10 }, (_, i) => `${i + 1}º Andar`),
                "Último andar",
            ],
        );
        await userEvent.click(
            screen.getByRole("option", { name: "Não informado" }),
        );

        expect(floorValue()).toBe("");
    });
});
