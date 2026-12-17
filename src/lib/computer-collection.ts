import type {
    CollectedDisk,
    CollectionDuplicate,
    ComputerCollection,
    ComputerCollectionResolved,
} from "@/types/computer-collection";

import { isRecord } from "./utils";

// --- Leitura do texto colado ou do arquivo -------------------------------

export type ParsedCollection =
    | { ok: true; collection: ComputerCollection }
    | { ok: false; error: string };

/**
 * Lê o JSON gerado pelo script. Só confere o que dá para explicar ao técnico
 * (JSON inválido, outro formato, outra versão); o resto o back valida.
 */
export function parseCollectionText(text: string): ParsedCollection {
    // O Bloco de Notas do Windows pode salvar com BOM
    const clean = text.replace(/^﻿/, "").trim();
    if (!clean)
        return {
            ok: false,
            error: "Cole o JSON da coleta ou escolha o arquivo.",
        };

    let data: unknown;
    try {
        data = JSON.parse(clean);
    } catch {
        return {
            ok: false,
            error: "O texto não é um JSON válido. Cole o conteúdo completo gerado pelo script.",
        };
    }
    if (!isRecord(data) || data.formato !== "netmanager-coleta") {
        return {
            ok: false,
            error: 'Este JSON não é uma coleta do NetManager (campo "formato" ausente ou diferente).',
        };
    }
    if (data.versao !== 1) {
        return {
            ok: false,
            error: `Versão da coleta não suportada (${String(data.versao)}). Baixe o script atual e colete de novo.`,
        };
    }
    return { ok: true, collection: data as unknown as ComputerCollection };
}

/**
 * O mesmo JSON, indentado, para o técnico ler; null se o texto não é um JSON
 * (aí quem cola ou carrega continua com o texto como veio).
 */
export function formatCollectionText(text: string): string | null {
    try {
        const data: unknown = JSON.parse(text.replace(/^\uFEFF/, "").trim());
        return isRecord(data) ? JSON.stringify(data, null, 2) : null;
    } catch {
        return null;
    }
}

// --- Texto das notes -----------------------------------------------------

/** "SSD 256 GB", "HDD 1 TB": igual ao texto que o back mostra quando não há correspondência */
export function formatCollectedDisk(
    disk: Pick<CollectedDisk, "tipo" | "tamanhoGB">,
): string {
    const labels = { SSD: "SSD", HDD: "HDD", NVME: "NVMe M.2" } as const;
    const size =
        disk.tamanhoGB >= 1000
            ? `${String(Math.round(disk.tamanhoGB / 10) / 100).replace(".", ",")} TB`
            : `${Math.round(disk.tamanhoGB)} GB`;
    const type =
        disk.tipo === "DESCONHECIDO" ? "tipo desconhecido" : labels[disk.tipo];
    return `${type} ${size}`;
}

/**
 * Linhas que a importação acrescenta às notes: o modelo do processador
 * (o campo guarda só a família) e os discos que não são o do sistema
 * (o formulário tem um campo de disco só).
 */
export function collectionNoteLines(
    collection: ComputerCollection,
    resolved: ComputerCollectionResolved,
): string[] {
    const systemDisk = collection.discos.find((d) => d.sistema);
    const lines = [`CPU coletada: ${resolved.processor.collected}`];
    const label = systemDisk ? "Disco adicional coletado" : "Disco coletado";
    for (const disk of collection.discos) {
        if (disk === systemDisk) continue;
        lines.push(`${label}: ${formatCollectedDisk(disk)}`);
    }
    return lines;
}

/**
 * Só acrescenta: o texto que já existe fica como está, e uma linha idêntica a
 * uma que já está nas notes não é repetida (importar duas vezes não duplica).
 */
export function appendNoteLines(
    notes: string | null | undefined,
    lines: string[],
): string {
    const current = notes ?? "";
    const existing = new Set(current.split(/\r?\n/).map((line) => line.trim()));
    const toAdd = [];
    for (const line of lines) {
        if (existing.has(line.trim())) continue;
        existing.add(line.trim());
        toAdd.push(line);
    }
    if (toAdd.length === 0) return current;
    if (current.trim() === "") return toAdd.join("\n");
    return `${current.replace(/\s+$/, "")}\n${toAdd.join("\n")}`;
}

// --- O que a importação preenche e os avisos -----------------------------

export type CollectionField =
    | "hostname"
    | "osId"
    | "processorId"
    | "memory"
    | "diskId"
    | "mac"
    | "notes";

export interface CollectionWarning {
    level: "warning" | "info";
    text: string;
}

export interface CollectionFill {
    /** Só os campos que a coleta trouxe; os demais não são tocados */
    values: Partial<Record<CollectionField, string>>;
    /** IPv4 a usar no modo manual, só se o back disse que está livre */
    ip: string | null;
    /** Campos preenchidos, para o destaque na tela */
    filled: CollectionField[];
    warnings: CollectionWarning[];
}

function describeDuplicates(list: CollectionDuplicate[]): string {
    const names = list
        .map((d) =>
            d.patrimony
                ? `patrimônio ${d.patrimony}`
                : d.hostname
                  ? `hostname ${d.hostname}`
                  : null,
        )
        .filter(Boolean);
    return names.length > 0
        ? names.join(", ")
        : "outro computador (sem permissão para ver qual)";
}

const IP_FALLBACK_TEXT: Record<string, string> = {
    unavailable: "indisponível",
    in_use: "já está em uso",
    not_registered: "não pertence a nenhuma rede cadastrada",
    wrong_network: "pertence a uma rede que não é de computadores",
};

export function buildCollectionFill(
    collection: ComputerCollection,
    resolved: ComputerCollectionResolved,
    cardIndex: number | null,
    currentNotes: string | null | undefined,
): CollectionFill {
    const values: CollectionFill["values"] = {};
    const warnings: CollectionWarning[] = [];
    const card =
        cardIndex === null ? null : (resolved.cards[cardIndex] ?? null);

    values.hostname = resolved.hostname;
    if (resolved.hostnameDuplicates.length > 0) {
        warnings.push({
            level: "warning",
            text: `Já existe computador com o hostname ${resolved.hostname}: ${describeDuplicates(resolved.hostnameDuplicates)}.`,
        });
    }

    if (resolved.operatingSystem.suggested) {
        values.osId = resolved.operatingSystem.suggested.id;
    } else {
        warnings.push({
            level: "warning",
            text: `Sistema operacional sem correspondência no catálogo (coletado: ${resolved.operatingSystem.collected}). Escolha manualmente.`,
        });
    }

    if (resolved.processor.suggested) {
        values.processorId = resolved.processor.suggested.id;
    } else {
        warnings.push({
            level: "warning",
            text: `Processador sem correspondência no catálogo (coletado: ${resolved.processor.collected}). Escolha manualmente.`,
        });
    }

    if (resolved.memory.suggested) {
        values.memory = resolved.memory.suggested;
    } else {
        warnings.push({
            level: "warning",
            text: `Memória sem opção equivalente (coletado: ${resolved.memory.collected}). Escolha manualmente.`,
        });
    }

    if (resolved.disk.suggested) {
        values.diskId = resolved.disk.suggested.id;
    } else if (resolved.disk.collected) {
        warnings.push({
            level: "warning",
            text: `Disco do sistema sem correspondência no catálogo (coletado: ${resolved.disk.collected}). Escolha manualmente.`,
        });
    } else {
        warnings.push({
            level: "warning",
            text: "O script não encontrou o disco do sistema. Escolha o disco manualmente.",
        });
    }

    let ip: string | null = null;
    if (!card) {
        warnings.push({
            level: "warning",
            text: "Nenhuma placa de rede com IP foi coletada. IP e MAC ficam como estão.",
        });
    } else {
        values.mac = card.mac;
        if (card.duplicate) {
            warnings.push({
                level: "warning",
                text: `O MAC ${card.mac} já está cadastrado em ${describeDuplicates([card.duplicate])}.`,
            });
        }
        if (card.ip.state === "available") {
            ip = card.ipv4;
        } else if (card.ip.state !== "own") {
            warnings.push({
                level: "warning",
                text: `O IP ${card.ipv4} não foi preenchido: ${card.ip.message ?? IP_FALLBACK_TEXT[card.ip.state] ?? "indisponível"}.`,
            });
        }
        if (card.dhcp) {
            warnings.push({
                level: "info",
                text: `A placa usa DHCP: o IP ${card.ipv4} pode mudar. Confira se ele está reservado.`,
            });
        }
    }

    const notes = appendNoteLines(
        currentNotes,
        collectionNoteLines(collection, resolved),
    );
    if (notes !== (currentNotes ?? "")) values.notes = notes;

    return {
        values,
        ip,
        filled: Object.keys(values) as CollectionField[],
        warnings,
    };
}

// --- Auditoria -----------------------------------------------------------

/** O registro veio de "Importar coleta" (o back grava details.source = "coleta") */
export function isViaCollection(
    details: Record<string, unknown> | null | undefined,
): boolean {
    return isRecord(details) && details.source === "coleta";
}
