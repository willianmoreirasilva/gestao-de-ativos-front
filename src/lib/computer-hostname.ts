// Regras do nome do computador (hostname) para a página "Coleta de computador".
// O Windows aceita nomes de até 15 caracteres (limite do NetBIOS); acima disso
// ele corta ou recusa. O NetManager aceita até 63, mas o nome é o do Windows.

export const HOSTNAME_MAX_LENGTH = 15;

/**
 * Padrão de nomes da organização, mostrado na página de ajuda (ex.:
 * "DEPTO-NNNN"). null enquanto não foi definido: a página mostra um aviso.
 */
export const ORGANIZATION_HOSTNAME_PATTERN: string | null = null;

export interface HostnameCheck {
    valid: boolean;
    problems: string[];
}

export function checkHostname(raw: string): HostnameCheck {
    const name = raw;
    const problems: string[] = [];

    if (name.trim() === "") {
        return { valid: false, problems: ["Digite o novo nome."] };
    }
    if (name.length > HOSTNAME_MAX_LENGTH) {
        problems.push(
            `Tem ${name.length} caracteres; o máximo é ${HOSTNAME_MAX_LENGTH}.`,
        );
    }
    if (/\s/.test(name)) problems.push("Não pode ter espaço.");

    const invalid = [
        ...new Set([...name].filter((c) => !/[A-Za-z0-9\-\s]/.test(c))),
    ];
    if (invalid.length > 0) {
        problems.push(
            `Só letras (sem acento), números e hífen. Tire: ${invalid.join(" ")}`,
        );
    }
    if (name.startsWith("-") || name.endsWith("-")) {
        problems.push("Não pode começar nem terminar com hífen.");
    }
    if (/^\d+$/.test(name)) {
        problems.push("Não pode ser só números.");
    }
    return { valid: problems.length === 0, problems };
}

/** Comando para o PowerShell como administrador; só para um nome válido */
export function renameCommand(name: string): string | null {
    return checkHostname(name).valid
        ? `Rename-Computer -NewName "${name}" -Restart`
        : null;
}
