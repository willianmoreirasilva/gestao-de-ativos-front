// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { copyToClipboard } from "./clipboard";

const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");

function setClipboard(value: unknown) {
    Object.defineProperty(navigator, "clipboard", {
        value,
        configurable: true,
    });
}

afterEach(() => {
    if (original) Object.defineProperty(navigator, "clipboard", original);
    else delete (navigator as unknown as Record<string, unknown>).clipboard;
    vi.restoreAllMocks();
    document.body.innerHTML = "";
});

describe("copyToClipboard", () => {
    it("HTTPS: usa navigator.clipboard", async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        setClipboard({ writeText });
        document.execCommand = vi.fn();

        expect(await copyToClipboard("AA:BB")).toBe(true);
        expect(writeText).toHaveBeenCalledWith("AA:BB");
        expect(document.execCommand).not.toHaveBeenCalled();
    });

    it("HTTP (navigator.clipboard indefinido): cai para execCommand com textarea e limpa depois", async () => {
        setClipboard(undefined);
        let copiedValue = "";
        document.execCommand = vi.fn((cmd: string) => {
            const ta = document.querySelector("textarea");
            copiedValue = ta?.value ?? "";
            return cmd === "copy";
        });

        expect(await copyToClipboard("123 456 789")).toBe(true);
        expect(document.execCommand).toHaveBeenCalledWith("copy");
        expect(copiedValue).toBe("123 456 789");
        expect(document.querySelector("textarea")).toBeNull();
    });

    it("clipboard recusa (permissão): tenta o execCommand", async () => {
        setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("no")) });
        document.execCommand = vi.fn().mockReturnValue(true);
        expect(await copyToClipboard("x")).toBe(true);
        expect(document.execCommand).toHaveBeenCalledWith("copy");
    });

    it("devolve false quando nada copia, sem lançar", async () => {
        setClipboard(undefined);
        document.execCommand = vi.fn().mockReturnValue(false);
        expect(await copyToClipboard("x")).toBe(false);
        document.execCommand = vi.fn(() => {
            throw new Error("bloqueado");
        });
        expect(await copyToClipboard("x")).toBe(false);
        expect(document.querySelector("textarea")).toBeNull();
    });

    it("dentro de um diálogo, o textarea fica no diálogo (foco preso do Radix)", async () => {
        setClipboard(undefined);
        document.body.innerHTML =
            '<div role="dialog"><button id="b">copiar</button></div>';
        const button = document.getElementById("b") as HTMLButtonElement;
        button.focus();
        let parentRole: string | null = null;
        document.execCommand = vi.fn(() => {
            parentRole =
                document
                    .querySelector("textarea")
                    ?.parentElement?.getAttribute("role") ?? null;
            return true;
        });
        await copyToClipboard("x");
        expect(parentRole).toBe("dialog");
        expect(document.activeElement).toBe(button);
    });
});
