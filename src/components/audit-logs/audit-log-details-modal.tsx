"use client";

import { Activity, Calendar, Check, Copy, Tag } from "lucide-react";
import React, { useState } from "react";
import { toast } from "sonner";

import { UserAvatar } from "@/components/avatar/user-avatar";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { getFormattedEntity } from "@/lib/audit-utils";
import { COPY_ERROR_MESSAGE, copyToClipboard } from "@/lib/clipboard";
import { isRecord } from "@/lib/utils";
import type { AuditLog } from "@/types/audit";

import { AuditLogActionBadge } from "./audit-log-action-badge";
import { AuditLogSourceBadge } from "./audit-log-source-badge";

interface AuditLogDetailsModalProps {
    log: AuditLog | null;
    isOpen: boolean;
    onClose: () => void;
}

const FIELD_LABELS: Record<string, string> = {
    ipId: "Endereço IP",
    ipAddress: "Endereço IP",
    connectedToSwitchId: "Switch Conectado",
    switchName: "Switch Conectado",
    switchId: "Switch",
    status: "Status",
    name: "Nome",
    description: "Descrição",
};

export function AuditLogDetailsModal({
    log,
    isOpen,
    onClose,
}: AuditLogDetailsModalProps) {
    const [copied, setCopied] = useState(false);

    if (!log) return null;

    const formattedDate = new Date(log.createdAt).toLocaleString("pt-BR", {
        dateStyle: "medium",
        timeStyle: "medium",
    });

    const handleCopyJson = async () => {
        const ok = await copyToClipboard(JSON.stringify(log.details, null, 2));
        if (!ok) {
            toast.error(COPY_ERROR_MESSAGE);
            return;
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const formatValue = (val: unknown): string => {
        if (val === null || val === undefined || val === "—") return "—";

        if (isRecord(val)) {
            const { address, name, label } = val;
            if (address && name) return `${String(address)} (${String(name)})`;
            if (address) return String(address);
            if (name) return String(name);
            if (label) return String(label);
            return JSON.stringify(val);
        }

        return String(val);
    };

    const renderChanges = () => {
        if (!log.details)
            return (
                <p className="text-sm text-muted-foreground italic">
                    Nenhum detalhe adicional registrado.
                </p>
            );

        const details = log.details;
        let diffs: Array<{ field: string; before: unknown; after: unknown }> =
            [];

        if (details.before || details.after) {
            const beforeObj = isRecord(details.before) ? details.before : {};
            const afterObj = isRecord(details.after) ? details.after : {};
            const allKeys = Array.from(
                new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)]),
            );

            diffs = allKeys
                .filter(
                    (key) =>
                        JSON.stringify(beforeObj[key]) !==
                        JSON.stringify(afterObj[key]),
                )
                .map((key) => ({
                    field: key,
                    before: beforeObj[key] ?? "—",
                    after: afterObj[key] ?? "—",
                }));
        } else if (isRecord(details.changes)) {
            diffs = Object.entries(details.changes).map(([field, val]) => ({
                field,
                before: (isRecord(val) ? val.before : undefined) ?? "—",
                after: (isRecord(val) ? val.after : undefined) ?? "—",
            }));
        }

        if (diffs.length > 0) {
            return (
                <div className="border border-border/80 rounded-xl overflow-x-auto bg-card">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-muted/40 border-b border-border text-muted-foreground font-semibold">
                            <tr>
                                <th className="p-3">Campo</th>
                                <th className="p-3">Antes</th>
                                <th className="p-3">Depois</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60 text-foreground">
                            {diffs.map((diff, i) => (
                                <tr key={i} className="hover:bg-muted/30">
                                    <td className="p-3 font-mono text-primary font-semibold break-all">
                                        {FIELD_LABELS[diff.field] || diff.field}
                                    </td>
                                    <td className="p-3 text-rose-600 dark:text-rose-400 font-mono break-all">
                                        {formatValue(diff.before)}
                                    </td>
                                    <td className="p-3 text-emerald-600 dark:text-emerald-400 font-mono break-all">
                                        {formatValue(diff.after)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            );
        }

        return (
            <div className="relative bg-muted/40 border border-border/80 rounded-xl p-4 font-mono text-xs text-foreground overflow-hidden">
                <button
                    onClick={handleCopyJson}
                    className="absolute top-3 right-3 z-10 flex items-center gap-1 bg-background hover:bg-muted text-foreground px-2 py-1 rounded-lg text-[11px] transition-colors border border-border shadow-2xs cursor-pointer"
                >
                    {copied ? (
                        <Check size={12} className="text-emerald-500" />
                    ) : (
                        <Copy size={12} />
                    )}
                    {copied ? "Copiado!" : "Copiar JSON"}
                </button>
                <pre className="whitespace-pre-wrap break-all pr-24 overflow-x-auto">
                    {JSON.stringify(log.details, null, 2)}
                </pre>
            </div>
        );
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="max-w-2xl w-full max-h-[90vh] bg-card border-border text-foreground p-6 flex flex-col overflow-hidden rounded-2xl shadow-lg">
                <DialogHeader className="shrink-0">
                    <DialogTitle className="text-lg font-semibold flex items-center gap-2">
                        <Activity className="w-5 h-5 text-primary" />
                        Detalhes da Atividade
                    </DialogTitle>
                </DialogHeader>

                <div className="space-y-6 pt-2 overflow-y-auto pr-1">
                    {/* Grid de Metadados */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-muted/30 border border-border/80 rounded-xl p-4">
                        <div className="flex items-start gap-3 min-w-0">
                            <UserAvatar
                                image={log.user.image}
                                name={log.user.name}
                                email={log.user.email}
                                className="h-10 w-10 border border-border"
                                fallbackClassName="bg-secondary text-primary text-xs font-bold"
                            />
                            <div className="min-w-0">
                                <span className="text-xs text-muted-foreground block">
                                    Usuário
                                </span>
                                <p className="text-sm font-semibold text-foreground truncate">
                                    {log.user.name}
                                </p>
                                <span className="text-xs text-muted-foreground truncate block">
                                    {log.user.email}
                                </span>
                            </div>
                        </div>

                        <div>
                            <span className="text-xs text-muted-foreground block">
                                Ação
                            </span>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <AuditLogActionBadge action={log.action} />
                                <AuditLogSourceBadge details={log.details} />
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            <Tag className="w-4 h-4 text-muted-foreground shrink-0" />
                            <div>
                                <span className="text-xs text-muted-foreground block">
                                    Entidade
                                </span>
                                <p className="text-sm font-semibold text-foreground">
                                    {getFormattedEntity(log)}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
                            <div>
                                <span className="text-xs text-muted-foreground block">
                                    Data/Hora
                                </span>
                                <p className="text-sm font-semibold text-foreground">
                                    {formattedDate}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Alterações */}
                    <div className="min-w-0">
                        <h4 className="text-sm font-medium text-foreground mb-2">
                            Alterações Registradas
                        </h4>
                        {renderChanges()}
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
