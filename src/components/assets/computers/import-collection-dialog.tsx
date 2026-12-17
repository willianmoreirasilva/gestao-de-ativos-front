"use client";

import {
    AlertTriangle,
    Download,
    FileUp,
    Info,
    Loader2,
    Wand2,
} from "lucide-react";
import { useRef, useState } from "react";

import { resolveComputerCollectionAction } from "@/actions/assets/computer-collection.action";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
    buildCollectionFill,
    parseCollectionText,
} from "@/lib/computer-collection";
import type {
    ComputerCollection,
    ComputerCollectionResolved,
} from "@/types/computer-collection";

export interface ImportedCollection {
    collection: ComputerCollection;
    resolved: ComputerCollectionResolved;
    /** Índice da placa escolhida em `resolved.cards`; null se não há placa */
    cardIndex: number | null;
}

interface ImportCollectionDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onApply: (imported: ImportedCollection) => void;
    /** Notes atuais do formulário, só para mostrar o que será acrescentado */
    currentNotes?: string | null;
}

export function ImportCollectionDialog({
    open,
    onOpenChange,
    onApply,
    currentNotes,
}: ImportCollectionDialogProps) {
    const [text, setText] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [step, setStep] = useState<{
        collection: ComputerCollection;
        resolved: ComputerCollectionResolved;
    } | null>(null);
    const [cardIndex, setCardIndex] = useState<number | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);

    const reset = () => {
        setText("");
        setError(null);
        setStep(null);
        setCardIndex(null);
        if (fileRef.current) fileRef.current.value = "";
    };

    const handleOpenChange = (next: boolean) => {
        if (!next) reset();
        onOpenChange(next);
    };

    const handleFile = async (file: File | undefined) => {
        if (!file) return;
        setError(null);
        setText(await file.text());
    };

    const handleAnalyze = async () => {
        setError(null);
        const parsed = parseCollectionText(text);
        if (!parsed.ok) {
            setError(parsed.error);
            return;
        }
        setLoading(true);
        try {
            const result = await resolveComputerCollectionAction(
                parsed.collection,
            );
            if (!result.success || !result.data) {
                setError(result.error ?? "Não foi possível conferir a coleta.");
                return;
            }
            setStep({ collection: parsed.collection, resolved: result.data });
            setCardIndex(
                result.data.suggestedCard ??
                    (result.data.cards.length > 0 ? 0 : null),
            );
        } finally {
            setLoading(false);
        }
    };

    const handleApply = () => {
        if (!step) return;
        onApply({ ...step, cardIndex });
        handleOpenChange(false);
    };

    const preview = step
        ? buildCollectionFill(
              step.collection,
              step.resolved,
              cardIndex,
              currentNotes,
          )
        : null;

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Wand2 size={16} /> Importar coleta
                    </DialogTitle>
                    <DialogDescription>
                        Preenche o cadastro com os dados lidos do computador.
                        Nada é salvo: você confere os campos e clica em Salvar.
                    </DialogDescription>
                </DialogHeader>

                {!step || !preview ? (
                    <div className="space-y-3">
                        <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1.5">
                            <p className="font-semibold">
                                No computador a cadastrar:
                            </p>
                            <ol className="list-decimal pl-4 space-y-0.5 text-muted-foreground">
                                <li>
                                    Baixe os dois arquivos abaixo e salve na
                                    mesma pasta.
                                </li>
                                <li>
                                    Dê dois cliques em{" "}
                                    <span className="font-mono">
                                        coletar.cmd
                                    </span>{" "}
                                    (não precisa de administrador).
                                </li>
                                <li>
                                    O resultado já fica copiado: cole aqui, ou
                                    escolha o arquivo{" "}
                                    <span className="font-mono">
                                        coleta-NOME.json
                                    </span>
                                    .
                                </li>
                            </ol>
                            <div className="flex flex-wrap gap-2 pt-1">
                                <Button
                                    asChild
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-xs gap-1.5"
                                >
                                    <a href="/scripts/coletar.cmd" download>
                                        <Download size={12} /> coletar.cmd
                                    </a>
                                </Button>
                                <Button
                                    asChild
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-xs gap-1.5"
                                >
                                    <a
                                        href="/scripts/coleta-netmanager.ps1"
                                        download
                                    >
                                        <Download size={12} />{" "}
                                        coleta-netmanager.ps1
                                    </a>
                                </Button>
                            </div>
                        </div>

                        <Textarea
                            value={text}
                            onChange={(e) => {
                                setText(e.target.value);
                                setError(null);
                            }}
                            placeholder='Cole aqui o JSON da coleta ({"formato":"netmanager-coleta",...})'
                            aria-label="JSON da coleta"
                            className="h-32 font-mono text-xs"
                        />
                        <div className="flex items-center gap-2">
                            <input
                                ref={fileRef}
                                type="file"
                                accept=".json,application/json,text/plain"
                                className="hidden"
                                aria-label="Arquivo da coleta"
                                onChange={(e) =>
                                    handleFile(e.target.files?.[0])
                                }
                            />
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 text-xs gap-1.5"
                                onClick={() => fileRef.current?.click()}
                            >
                                <FileUp size={13} /> Escolher arquivo
                            </Button>
                        </div>

                        {error && (
                            <p
                                role="alert"
                                className="text-xs text-destructive font-medium"
                            >
                                {error}
                            </p>
                        )}

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => handleOpenChange(false)}
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="button"
                                onClick={handleAnalyze}
                                disabled={loading || text.trim() === ""}
                            >
                                {loading ? (
                                    <>
                                        <Loader2
                                            size={14}
                                            className="animate-spin"
                                        />{" "}
                                        Conferindo...
                                    </>
                                ) : (
                                    "Conferir coleta"
                                )}
                            </Button>
                        </DialogFooter>
                    </div>
                ) : (
                    <div className="space-y-3">
                        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs rounded-lg border border-border p-3">
                            <Row
                                label="Hostname"
                                value={step.resolved.hostname}
                            />
                            <Row
                                label="Sistema"
                                value={
                                    step.resolved.operatingSystem.suggested
                                        ?.name ??
                                    `sem correspondência (${step.resolved.operatingSystem.collected})`
                                }
                                ok={!!step.resolved.operatingSystem.suggested}
                            />
                            <Row
                                label="Processador"
                                value={
                                    step.resolved.processor.suggested?.name ??
                                    `sem correspondência (${step.resolved.processor.collected})`
                                }
                                ok={!!step.resolved.processor.suggested}
                                extra={`modelo ${step.resolved.processor.collected} vai para as notas`}
                            />
                            <Row
                                label="Memória"
                                value={
                                    step.resolved.memory.suggested ??
                                    `sem opção (${step.resolved.memory.collected})`
                                }
                                ok={!!step.resolved.memory.suggested}
                            />
                            <Row
                                label="Disco"
                                value={
                                    step.resolved.disk.suggested?.name ??
                                    `sem correspondência (${step.resolved.disk.collected ?? "não encontrado"})`
                                }
                                ok={!!step.resolved.disk.suggested}
                            />
                        </dl>

                        {step.resolved.cards.length > 0 ? (
                            <fieldset className="space-y-1.5">
                                <legend className="text-xs font-semibold mb-1">
                                    Placa de rede (IP e MAC)
                                </legend>
                                {step.resolved.cards.map((card, i) => (
                                    <label
                                        key={`${card.mac}-${i}`}
                                        className="flex items-start gap-2 rounded-lg border border-border p-2 text-xs cursor-pointer has-[:checked]:border-primary"
                                    >
                                        <input
                                            type="radio"
                                            name="placa"
                                            checked={cardIndex === i}
                                            onChange={() => setCardIndex(i)}
                                            className="mt-0.5"
                                        />
                                        <span>
                                            <span className="font-medium">
                                                {card.nome}
                                            </span>
                                            <span className="block font-mono text-muted-foreground">
                                                {card.ipv4} · {card.mac}
                                                {card.dhcp ? " · DHCP" : ""}
                                            </span>
                                        </span>
                                    </label>
                                ))}
                            </fieldset>
                        ) : null}

                        {preview.warnings.length > 0 && (
                            <ul className="space-y-1.5" aria-label="Avisos">
                                {preview.warnings.map((w, i) => (
                                    <li
                                        key={i}
                                        className={
                                            w.level === "warning"
                                                ? "flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300"
                                                : "flex gap-2 rounded-lg border border-border bg-muted/30 p-2 text-xs text-muted-foreground"
                                        }
                                    >
                                        {w.level === "warning" ? (
                                            <AlertTriangle
                                                size={14}
                                                className="shrink-0 mt-0.5"
                                            />
                                        ) : (
                                            <Info
                                                size={14}
                                                className="shrink-0 mt-0.5"
                                            />
                                        )}
                                        <span>{w.text}</span>
                                    </li>
                                ))}
                            </ul>
                        )}

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => setStep(null)}
                            >
                                Voltar
                            </Button>
                            <Button type="button" onClick={handleApply}>
                                Preencher formulário
                            </Button>
                        </DialogFooter>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

function Row({
    label,
    value,
    ok = true,
    extra,
}: {
    label: string;
    value: string;
    ok?: boolean;
    extra?: string;
}) {
    return (
        <>
            <dt className="text-muted-foreground">{label}</dt>
            <dd
                className={
                    ok
                        ? "font-medium"
                        : "font-medium text-amber-600 dark:text-amber-400"
                }
            >
                {value}
                {extra && (
                    <span className="block text-[11px] font-normal text-muted-foreground">
                        {extra}
                    </span>
                )}
            </dd>
        </>
    );
}
