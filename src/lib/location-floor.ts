/**
 * Exibição do campo "andar" das localidades.
 *
 * O andar é gravado como texto livre, então o mesmo andar pode vir escrito de
 * jeitos diferentes ("2", "2º andar", "terreo", "Térreo"). A comparação ignora
 * maiúsculas, acentos e espaços extras.
 */

/** Minúsculas, sem acentos e com os espaços normalizados */
function normalize(value: string) {
    return value
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

const NAMED_FLOORS: Record<string, string> = {
    terreo: "Térreo",
    subsolo: "Subsolo",
    ultimo: "Último andar",
    "ultimo andar": "Último andar",
};

// "2", "2º", "2°", "2o", "2ª", "2 andar", "2º andar"
const NUMBERED_FLOOR = /^(\d+)\s*[º°oª]?\s*(andar)?$/;

/**
 * Texto do andar para a tela, ou `null` quando não há andar
 * (vazio ou "N/A"). Um valor fora das regras aparece como foi gravado.
 */
export function formatFloor(floor?: string | null): string | null {
    const raw = floor?.trim();
    if (!raw) return null;

    const key = normalize(raw);
    if (key === "n/a") return null;

    const named = NAMED_FLOORS[key];
    if (named) return named;

    const numbered = NUMBERED_FLOOR.exec(key);
    if (numbered) return `${Number(numbered[1])}º Andar`;

    return raw;
}

/**
 * Opções do select de andar no cadastro de localidade. O `value` é o que
 * fica gravado; os números seguem o formato que já existia ("2").
 */
export const FLOOR_OPTIONS = [
    { value: "Subsolo", label: "Subsolo" },
    { value: "Térreo", label: "Térreo" },
    ...Array.from({ length: 10 }, (_, i) => ({
        value: String(i + 1),
        label: `${i + 1}º Andar`,
    })),
    { value: "Último andar", label: "Último andar" },
] as const satisfies readonly { value: string; label: string }[];

/**
 * Opção do select que corresponde a um valor gravado ("3º andar" → "3",
 * "terreo" → "Térreo"), ou `null` se nenhuma corresponde (vazio, "N/A" ou
 * valor fora da lista, como "11" ou "Mezanino").
 */
export function floorOptionValue(floor?: string | null): string | null {
    const label = formatFloor(floor);
    if (!label) return null;
    return (
        FLOOR_OPTIONS.find((option) => option.label === label)?.value ?? null
    );
}

/** Vazio ou "N/A" (como gravam os dados antigos) contam como "sem valor" */
export function isBlankLocationValue(value?: string | null) {
    const raw = value?.trim();
    return !raw || raw.toUpperCase() === "N/A";
}
