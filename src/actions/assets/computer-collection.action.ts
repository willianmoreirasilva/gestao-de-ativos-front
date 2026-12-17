"use server";

import { getServerApi } from "@/lib/server-api";
import type {
    ComputerCollection,
    ComputerCollectionResolved,
} from "@/types/computer-collection";

import { ActionResponse, handleError } from "./helpers";

/**
 * Confere a coleta com o catálogo e a rede (nada é gravado). O back valida o
 * JSON inteiro e devolve as sugestões e os avisos de IP, MAC e hostname.
 * `assetId` (edição) tira o próprio computador dos duplicados e do IP em uso.
 */
export async function resolveComputerCollectionAction(
    collection: ComputerCollection,
    assetId?: string,
): Promise<ActionResponse<ComputerCollectionResolved>> {
    try {
        const api = await getServerApi();
        const response = await api.post(
            "/api/computers/collection/resolve",
            collection,
            { params: assetId ? { assetId } : undefined },
        );
        return { success: true, data: response.data.data };
    } catch (error) {
        return (await handleError(
            error,
            "Não foi possível conferir a coleta.",
        )) as ActionResponse<ComputerCollectionResolved>;
    }
}
