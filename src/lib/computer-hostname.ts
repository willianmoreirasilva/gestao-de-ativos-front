// Regras do nome do computador (hostname) para a página "Coleta de computador".
// O Windows aceita nomes de até 15 caracteres (limite do NetBIOS); acima disso
// ele corta ou recusa. O NetManager aceita até 63, mas o nome é o do Windows.

export const HOSTNAME_MAX_LENGTH = 15;

/**
 * Padrão de nomes da organização (definido em 18/12/2026), mostrado na página
 * de ajuda. null esconde o padrão e a conferência dele.
 */
export const ORGANIZATION_HOSTNAME_PATTERN: string | null =
    "SETOR-IDENTIFICACAO";

/** Exemplos mostrados na página de ajuda */
export const ORGANIZATION_HOSTNAME_EXAMPLES = [
    "DI-PCWILL",
    "SECEAD-BALCAO01",
    "SEC-MARIA",
    "FINEAD-ANA",
] as const;

// SETOR-IDENTIFICACAO: duas partes de letras maiúsculas e números, separadas
// por um hífen (o tamanho total já é conferido por checkHostname)
const ORGANIZATION_PATTERN_REGEX = /^[A-Z0-9]+-[A-Z0-9]+$/;

/**
 * Confere o nome contra o padrão da organização. É só um aviso: o Windows
 * aceita outros nomes e computadores antigos (DESKTOP-XXXX) seguem válidos.
 * Devolve [] quando está no padrão (ou quando ainda não há padrão).
 */
export function checkOrganizationPattern(raw: string): string[] {
    if (!ORGANIZATION_HOSTNAME_PATTERN || raw.trim() === "") return [];
    if (ORGANIZATION_PATTERN_REGEX.test(raw)) return [];
    const problems = [];
    if (raw !== raw.toUpperCase()) {
        problems.push(`Use maiúsculas: ${raw.toUpperCase()}.`);
    }
    const parts = raw.split("-").filter(Boolean);
    if (parts.length < 2) {
        problems.push(
            `Falta o hífen entre o setor e a identificação (${ORGANIZATION_HOSTNAME_PATTERN}).`,
        );
    } else if (raw.split("-").length > 2) {
        problems.push(
            `Use um só hífen, entre o setor e a identificação (${ORGANIZATION_HOSTNAME_PATTERN}).`,
        );
    }
    return problems.length > 0
        ? problems
        : [`Fora do padrão ${ORGANIZATION_HOSTNAME_PATTERN}.`];
}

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
