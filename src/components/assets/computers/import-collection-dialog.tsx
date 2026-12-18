"use client";

import {
    AlertTriangle,
    Download,
    FileUp,
    Info,
    Loader2,
    Wand2,
} from "lucide-react";
import { type ClipboardEvent, useRef, useState } from "react";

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
    buildCollectionDiff,
    buildCollectionFill,
    type CollectionCurrent,
    type CollectionField,
    formatCollectionText,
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
    /** `selected` só vem na edição: os campos marcados no quadro "Atual × Coletado" */
    onApply: (
        imported: ImportedCollection,
        selected?: CollectionField[],
    ) => void;
    /** Notes atuais do formulário, só para mostrar o que será acrescentado */
    currentNotes?: string | null;
    /**
     * Edição de um computador já cadastrado: a conferência tira o próprio
     * computador dos duplicados e o passo final é o quadro "Atual × Coletado".
     */
    edit?: { assetId: string; current: CollectionCurrent };
}

export function ImportCollectionDialog({
    open,
    onOpenChange,
    onApply,
    currentNotes,
    edit,
}: ImportCollectionDialogProps) {
    const [text, setText] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [step, setStep] = useState<{
        collection: ComputerCollection;
        resolved: ComputerCollectionResolved;
    } | null>(null);
    const [cardIndex, setCardIndex] = useState<number | null>(null);
    // Edição: campos que o técnico desmarcou no quadro (o resto segue "changed")
    const [unchecked, setUnchecked] = useState<Set<CollectionField>>(new Set());
    const fileRef = useRef<HTMLInputElement>(null);

    const reset = () => {
        setUnchecked(new Set());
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
        const raw = await file.text();
        setText(formatCollectionText(raw) ?? raw);
    };

    // Colou um JSON válido: mostra indentado, para ler (o texto vira o JSON todo)
    const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
        const formatted = formatCollectionText(e.clipboardData.getData("text"));
        if (formatted === null) return;
        e.preventDefault();
        setText(formatted);
        setError(null);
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
                edit?.assetId,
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
        onApply(
            { ...step, cardIndex },
            diff
                ? diff.rows
                      .filter((r) => r.changed && !unchecked.has(r.field))
                      .map((r) => r.field)
                : undefined,
        );
        handleOpenChange(false);
    };

    const diff =
        step && edit
            ? buildCollectionDiff(
                  step.collection,
                  step.resolved,
                  cardIndex,
                  edit.current,
              )
            : null;
    const selectedCount = diff
        ? diff.rows.filter((r) => r.changed && !unchecked.has(r.field)).length
        : 0;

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
            <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-2xl flex-col gap-3 overflow-hidden p-4 sm:p-6">
                <DialogHeader className="shrink-0 pr-6">
                    <DialogTitle className="flex items-center gap-2">
                        <Wand2 size={16} /> Importar coleta
                    </DialogTitle>
                    <DialogDescription>
                        {edit
                            ? "Compara os dados lidos do computador com o cadastro. Nada é salvo: você escolhe o que aplicar, confere o formulário e clica em Salvar."
                            : "Preenche o cadastro com os dados lidos do computador. Nada é salvo: você confere os campos e clica em Salvar."}
                    </DialogDescription>
                </DialogHeader>

                {!step || !preview ? (
                    <div className="min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto pr-1">
                        <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1.5 break-words">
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
                            <p className="pt-0.5">
                                <a
                                    href="/assets/computers/coleta"
                                    target="_blank"
                                    rel="noopener"
                                    className="font-medium text-primary underline underline-offset-2"
                                >
                                    Passo a passo completo e solução de
                                    problemas
                                </a>
                            </p>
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
                            onPaste={handlePaste}
                            placeholder='Cole aqui o JSON da coleta ({"formato":"netmanager-coleta",...})'
                            aria-label="JSON da coleta"
                            className="field-sizing-fixed h-40 max-h-60 min-w-0 resize-none overflow-x-hidden overflow-y-auto font-mono text-xs break-all whitespace-pre-wrap"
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
                    </div>
                ) : (
                    <div className="min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto pr-1">
                        {diff && (
                            <div
                                className="space-y-1.5"
                                aria-label="Atual × Coletado"
                            >
                                <p className="text-xs font-semibold">
                                    Atual × Coletado
                                </p>
                                {diff.rows.map((row) => {
                                    const checked =
                                        row.changed &&
                                        !unchecked.has(row.field);
                                    return (
                                        <label
                                            key={row.field}
                                            className={
                                                row.changed
                                                    ? "flex items-start gap-2 rounded-lg border border-border p-2 text-xs cursor-pointer has-[:checked]:border-primary"
                                                    : "flex items-start gap-2 rounded-lg border border-border/60 p-2 text-xs text-muted-foreground"
                                            }
                                        >
                                            <input
                                                type="checkbox"
                                                aria-label={`Aplicar ${row.label}`}
                                                checked={checked}
                                                disabled={!row.changed}
                                                onChange={(e) =>
                                                    setUnchecked((prev) => {
                                                        const next = new Set(
                                                            prev,
                                                        );
                                                        if (e.target.checked)
                                                            next.delete(
                                                                row.field,
                                                            );
                                                        else
                                                            next.add(row.field);
                                                        return next;
                                                    })
                                                }
                                                className="mt-0.5"
                                            />
                                            <span className="min-w-0 flex-1 break-words">
                                                <span className="font-medium text-foreground">
                                                    {row.label}
                                                </span>
                                                {!row.changed &&
                                                    row.value !== null && (
                                                        <span className="ml-1.5">
                                                            (sem mudança)
                                                        </span>
                                                    )}
                                                <span className="block">
                                                    Atual: {row.current}
                                                </span>
                                                <span
                                                    className={
                                                        row.value === null
                                                            ? "block whitespace-pre-line text-amber-600 dark:text-amber-400"
                                                            : "block whitespace-pre-line"
                                                    }
                                                >
                                                    {row.field === "notes"
                                                        ? "Acrescentar:\n"
                                                        : "Coletado: "}
                                                    {row.collected}
                                                </span>
                                            </span>
                                        </label>
                                    );
                                })}
                            </div>
                        )}

                        {!diff && (
                            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-xs rounded-lg border border-border p-3">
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
                                    ok={
                                        !!step.resolved.operatingSystem
                                            .suggested
                                    }
                                />
                                <Row
                                    label="Processador"
                                    value={
                                        step.resolved.processor.suggested
                                            ?.name ??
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
                        )}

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
                                        <span className="min-w-0 break-words">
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

                        {(diff ?? preview).warnings.length > 0 && (
                            <ul className="space-y-1.5" aria-label="Avisos">
                                {(diff ?? preview).warnings.map((w, i) => (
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
                                        <span className="min-w-0 break-words">
                                            {w.text}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}

                {!step || !preview ? (
                    <DialogFooter className="shrink-0 gap-2">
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
                ) : (
                    <DialogFooter className="shrink-0 gap-2">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => setStep(null)}
                        >
                            Voltar
                        </Button>
                        <Button
                            type="button"
                            onClick={handleApply}
                            disabled={!!diff && selectedCount === 0}
                        >
                            {diff
                                ? `Aplicar selecionados (${selectedCount})`
                                : "Preencher formulário"}
                        </Button>
                    </DialogFooter>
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
                        ? "min-w-0 font-medium break-words"
                        : "min-w-0 font-medium break-words text-amber-600 dark:text-amber-400"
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
