// Formato do JSON gerado por public/scripts/coleta-netmanager.ps1 e a resposta
// de POST /api/computers/collection/resolve (o back é quem valida tudo).

export type CollectedDiskType = "SSD" | "HDD" | "NVME" | "DESCONHECIDO";

export interface CollectedDisk {
    tipo: CollectedDiskType;
    tamanhoGB: number;
    sistema: boolean;
}

export interface ComputerCollection {
    formato: "netmanager-coleta";
    versao: 1;
    coletadoEm: string;
    hostname: string;
    processador: string;
    memoriaGB: number;
    sistema: { nome: string; versao?: string; build?: string };
    discos: CollectedDisk[];
    placas: {
        nome: string;
        ipv4: string;
        mac: string;
        dhcp: boolean;
        gateway: boolean;
    }[];
}

export type CollectedIpState =
    | "available"
    | "own"
    | "unavailable"
    | "in_use"
    | "not_registered"
    | "wrong_network";

/** Ativo que já usa o MAC ou o hostname (sem identificação para quem não pode ver o computador) */
export interface CollectionDuplicate {
    assetId: string | null;
    patrimony: string | null;
    hostname: string | null;
}

export interface CollectionCard {
    nome: string;
    ipv4: string;
    mac: string;
    dhcp: boolean;
    gateway: boolean;
    ip: { state: CollectedIpState; message: string | null };
    duplicate: CollectionDuplicate | null;
}

interface Suggestion {
    suggested: { id: string; name: string } | null;
    collected: string;
}

export interface ComputerCollectionResolved {
    hostname: string;
    hostnameDuplicates: CollectionDuplicate[];
    cards: CollectionCard[];
    suggestedCard: number | null;
    memory: { suggested: string | null; collected: string };
    processor: Suggestion;
    operatingSystem: Suggestion;
    disk: {
        suggested: { id: string; name: string } | null;
        collected: string | null;
    };
}
