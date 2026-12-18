// Copiar para a área de transferência.
// `navigator.clipboard` só existe em contexto seguro (HTTPS ou localhost). O
// NetManager também roda em HTTP (http://IP-do-servidor), onde ele é undefined:
// nesse caso usa `document.execCommand("copy")` com um textarea fora da tela.

function copyWithExecCommand(text: string): boolean {
    if (typeof document === "undefined") return false;

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.setAttribute("aria-hidden", "true");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";

    // Dentro de um diálogo (Radix) o foco fica preso nele: o textarea precisa
    // estar no mesmo diálogo, senão o foco volta e a cópia falha
    const active = document.activeElement;
    const host =
        (active instanceof Element
            ? active.closest('[role="dialog"]')
            : null) ?? document.body;
    host.appendChild(textarea);

    const previous = active instanceof HTMLElement ? active : null;
    try {
        textarea.focus({ preventScroll: true });
        textarea.select();
        textarea.setSelectionRange(0, text.length);
        return document.execCommand("copy");
    } catch {
        return false;
    } finally {
        host.removeChild(textarea);
        previous?.focus({ preventScroll: true });
    }
}

/** Copia o texto; devolve true se copiou (em HTTPS ou em HTTP) */
export async function copyToClipboard(text: string): Promise<boolean> {
    if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
    ) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            // permissão negada ou documento sem foco: tenta o método antigo
        }
    }
    return copyWithExecCommand(text);
}

export const COPY_ERROR_MESSAGE =
    "Não foi possível copiar. Selecione o texto e copie manualmente.";
