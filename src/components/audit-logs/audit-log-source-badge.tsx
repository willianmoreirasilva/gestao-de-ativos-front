import { Wand2 } from "lucide-react";

import { isViaCollection } from "@/lib/computer-collection";

interface AuditLogSourceBadgeProps {
    details: Record<string, unknown> | null | undefined;
}

/**
 * Selo "via coleta": o cadastro ou a alteração do computador foi preenchido
 * por "Importar coleta" (details.source = "coleta"). É um rótulo informado
 * pelo formulário, não uma garantia.
 */
export function AuditLogSourceBadge({ details }: AuditLogSourceBadgeProps) {
    if (!isViaCollection(details)) return null;
    return (
        <span
            title="Preenchido pela importação de coleta do computador"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20"
        >
            <Wand2 size={11} aria-hidden />
            via coleta
        </span>
    );
}
