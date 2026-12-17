"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Cpu, Loader2, Trash2, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Resolver } from "react-hook-form";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { updateComputerSpecsAction } from "@/actions/assets/computers.actions";
import {
    ImportCollectionDialog,
    type ImportedCollection,
} from "@/components/assets/computers/import-collection-dialog";
import { Button } from "@/components/ui/button";
import { ComboboxSearch } from "@/components/ui/combobox-search";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FieldError } from "@/components/users/field-error";
import {
    buildCollectionDiff,
    type CollectionCurrent,
    type CollectionField,
} from "@/lib/computer-collection";
import { MEMORY_OPTIONS } from "@/lib/memory-options";
import type { ComputerDetails } from "@/types/assets";

const macRegex = /^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/;

const hardwareSchema = z.object({
    hostname: z.string().trim().min(1, "Hostname é obrigatório"),
    // Opcional: há computadores sem um usuário específico
    username: z.string().trim().optional(),
    anydesk: z.string().nullable().optional(), // 👈 Campo AnyDesk adicionado ao schema
    processorId: z.string().optional(),
    osId: z.string().optional(),
    diskId: z.string().optional(),
    memory: z.string().optional(),
    mac: z
        .string()
        .nullable()
        .optional()
        .refine((val) => !val || val.trim() === "" || macRegex.test(val), {
            message: "Formato de MAC inválido. Ex: 00:1A:3F:F1:4C:C2",
        }),
    notes: z.string().nullable().optional(),
});

type HardwareFormValues = z.infer<typeof hardwareSchema>;
type OptionItem = { id: string; name: string };

interface SystemSpecsEditModalProps {
    isOpen: boolean;
    onClose: () => void;
    assetId: string;
    computer?: ComputerDetails | null;
    options: {
        processors: OptionItem[];
        operatingSystems: OptionItem[];
        disks: OptionItem[];
    };
}

// O formulário mora dentro do DialogContent, que desmonta ao fechar: cada
// abertura recomeça com os valores atuais do computador, sem reset em effect.
function SystemSpecsForm({
    onClose,
    assetId,
    computer,
    options,
}: Omit<SystemSpecsEditModalProps, "isOpen">) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [apiError, setApiError] = useState<string | null>(null);
    const [importOpen, setImportOpen] = useState(false);
    // Campos que "Importar coleta" aplicou: se houver, o salvamento vai como "coleta"
    const [applied, setApplied] = useState<CollectionField[]>([]);

    const form = useForm<HardwareFormValues>({
        resolver: zodResolver(hardwareSchema) as Resolver<HardwareFormValues>,
        defaultValues: {
            hostname: computer?.hostname || "",
            username: computer?.username || "",
            anydesk: computer?.anydesk || "",
            processorId: computer?.processor?.id || "",
            osId: computer?.operatingSystem?.id || "",
            diskId: computer?.disk?.id || "",
            memory: computer?.memory || "",
            mac: computer?.mac || "",
            notes: computer?.notes || "",
        },
    });

    // Converte strings vazias ou com apenas espaços em `null` para o banco
    const normalizeNullableString = (val?: string | null) => {
        if (!val) return null;
        const trimmed = val.trim();
        return trimmed === "" ? null : trimmed;
    };

    async function onSubmit(data: HardwareFormValues) {
        setApiError(null);

        startTransition(async () => {
            const payload = {
                hostname: data.hostname,
                // Vazio apaga o usuário (grava NULL, nunca um texto padrão)
                username: normalizeNullableString(data.username),
                anydesk: normalizeNullableString(data.anydesk),
                processorId: normalizeNullableString(data.processorId),
                osId: normalizeNullableString(data.osId),
                diskId: normalizeNullableString(data.diskId),
                memory: normalizeNullableString(data.memory),
                mac: normalizeNullableString(data.mac),
                notes: normalizeNullableString(data.notes),
            };

            const response = await updateComputerSpecsAction(
                assetId,
                payload,
                applied.length > 0 ? { source: "coleta" } : undefined,
            );

            if (response.success) {
                toast.success("Especificações técnicas atualizadas!");
                router.refresh();
                onClose();
            } else {
                setApiError(response.error || "Erro ao salvar especificações.");
            }
        });
    }

    const nameOf = (list: OptionItem[], id?: string) =>
        list.find((o) => o.id === id)?.name ?? "";

    // Valores do formulário agora (pode haver edição ainda não salva)
    const currentForCollection = (): CollectionCurrent => {
        const v = form.getValues();
        const item = (value?: string | null, label?: string) => ({
            value: value ?? "",
            label: label || value || "—",
        });
        return {
            hostname: item(v.hostname),
            osId: item(v.osId, nameOf(options.operatingSystems, v.osId)),
            processorId: item(
                v.processorId,
                nameOf(options.processors, v.processorId),
            ),
            memory: item(v.memory),
            diskId: item(v.diskId, nameOf(options.disks, v.diskId)),
            mac: item(v.mac),
            notes: item(v.notes, v.notes ? "texto existente" : "vazio"),
        };
    };

    function handleImport(
        imported: ImportedCollection,
        selected?: CollectionField[],
    ) {
        const diff = buildCollectionDiff(
            imported.collection,
            imported.resolved,
            imported.cardIndex,
            currentForCollection(),
        );
        const chosen = diff.rows.filter(
            (r) => r.value !== null && selected?.includes(r.field),
        );
        for (const row of chosen) {
            form.setValue(row.field, row.value as string, {
                shouldDirty: true,
                shouldValidate: true,
            });
        }
        if (chosen.length > 0) {
            setApplied((prev) => [
                ...new Set([...prev, ...chosen.map((r) => r.field)]),
            ]);
            toast.success(
                `${chosen.length} campo(s) aplicado(s). Confira e clique em Salvar.`,
            );
        }
    }

    return (
        <>
            <Form {...form}>
                <form
                    onSubmit={form.handleSubmit(onSubmit)}
                    className="space-y-4 pt-2"
                >
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs gap-1.5"
                            onClick={() => setImportOpen(true)}
                        >
                            <Wand2 size={13} /> Importar coleta
                        </Button>
                        {applied.length > 0 && (
                            <span className="text-xs text-emerald-700 dark:text-emerald-300">
                                Aplicado da coleta: {applied.length} campo(s).
                                Confira antes de salvar.
                            </span>
                        )}
                    </div>

                    {/* Hostname e Usuário */}
                    <div className="grid grid-cols-2 gap-4">
                        <FormField
                            control={form.control}
                            name="hostname"
                            render={({ field, fieldState }) => (
                                <FormItem>
                                    <FormLabel className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Hostname *
                                    </FormLabel>
                                    <FormControl>
                                        <Input
                                            {...field}
                                            className="h-9 text-xs"
                                        />
                                    </FormControl>
                                    <FieldError
                                        errors={
                                            fieldState.error?.message
                                                ? [fieldState.error.message]
                                                : undefined
                                        }
                                    />
                                </FormItem>
                            )}
                        />

                        <FormField
                            control={form.control}
                            name="username"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Usuário
                                    </FormLabel>
                                    <FormControl>
                                        <Input
                                            {...field}
                                            className="h-9 text-xs"
                                        />
                                    </FormControl>
                                </FormItem>
                            )}
                        />
                    </div>

                    {/* Código AnyDesk e Endereço MAC em 2 Colunas */}
                    <div className="grid grid-cols-2 gap-4">
                        <FormField
                            control={form.control}
                            name="anydesk"
                            render={({ field, fieldState }) => (
                                <FormItem>
                                    <FormLabel className="text-xs font-bold text-rose-600 dark:text-rose-400">
                                        Código AnyDesk
                                    </FormLabel>
                                    <FormControl>
                                        <Input
                                            {...field}
                                            value={field.value || ""}
                                            placeholder="Ex: 123 456 789"
                                            className="h-9 text-xs font-mono"
                                        />
                                    </FormControl>
                                    <FieldError
                                        errors={
                                            fieldState.error?.message
                                                ? [fieldState.error.message]
                                                : undefined
                                        }
                                    />
                                </FormItem>
                            )}
                        />

                        <FormField
                            control={form.control}
                            name="mac"
                            render={({ field, fieldState }) => (
                                <FormItem>
                                    <FormLabel className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Endereço MAC
                                    </FormLabel>
                                    <FormControl>
                                        <Input
                                            {...field}
                                            value={field.value || ""}
                                            placeholder="Ex: 00:1A:3F:F1:4C:C2"
                                            className="h-9 text-xs font-mono uppercase"
                                        />
                                    </FormControl>
                                    <FieldError
                                        errors={
                                            fieldState.error?.message
                                                ? [fieldState.error.message]
                                                : undefined
                                        }
                                    />
                                </FormItem>
                            )}
                        />
                    </div>

                    {/* Processador */}
                    <FormField
                        control={form.control}
                        name="processorId"
                        render={({ field }) => (
                            <FormItem className="flex flex-col">
                                <FormLabel className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                    Processador (CPU)
                                </FormLabel>
                                <ComboboxSearch
                                    options={options.processors}
                                    value={field.value || ""}
                                    onChange={field.onChange}
                                    placeholder="Selecionar processador (ou deixe vazio)..."
                                />
                            </FormItem>
                        )}
                    />

                    {/* Memória RAM e Armazenamento */}
                    <div className="grid grid-cols-2 gap-4">
                        <FormField
                            control={form.control}
                            name="memory"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Memória RAM
                                    </FormLabel>
                                    <Select
                                        onValueChange={field.onChange}
                                        value={field.value || ""}
                                    >
                                        <FormControl>
                                            <SelectTrigger className="h-9 text-xs">
                                                <SelectValue placeholder="Limpar / Selecionar" />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            <SelectItem
                                                value=""
                                                className="text-xs text-muted-foreground italic"
                                            >
                                                Remover / Desvincular
                                            </SelectItem>
                                            {MEMORY_OPTIONS.map((m) => (
                                                <SelectItem
                                                    key={m}
                                                    value={m}
                                                    className="text-xs"
                                                >
                                                    {m}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </FormItem>
                            )}
                        />

                        <FormField
                            control={form.control}
                            name="diskId"
                            render={({ field }) => (
                                <FormItem className="flex flex-col">
                                    <FormLabel className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Armazenamento
                                    </FormLabel>
                                    <ComboboxSearch
                                        options={options.disks}
                                        value={field.value || ""}
                                        onChange={field.onChange}
                                        placeholder="Selecionar disco (ou deixe vazio)..."
                                    />
                                </FormItem>
                            )}
                        />
                    </div>

                    {/* Sistema Operacional */}
                    <FormField
                        control={form.control}
                        name="osId"
                        render={({ field }) => (
                            <FormItem className="flex flex-col">
                                <FormLabel className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                    Sistema Operacional
                                </FormLabel>
                                <ComboboxSearch
                                    options={options.operatingSystems}
                                    value={field.value || ""}
                                    onChange={field.onChange}
                                    placeholder="Selecionar OS (ou deixe vazio)..."
                                />
                            </FormItem>
                        )}
                    />

                    {/* Notas / Observações */}
                    <FormField
                        control={form.control}
                        name="notes"
                        render={({ field }) => (
                            <FormItem>
                                <div className="flex items-center justify-between">
                                    <FormLabel className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Notas / Observações
                                    </FormLabel>
                                    {field.value && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            onClick={() =>
                                                form.setValue("notes", "")
                                            }
                                            className="h-6 px-2 text-[10px] text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 gap-1"
                                        >
                                            <Trash2 size={12} /> Excluir nota
                                        </Button>
                                    )}
                                </div>
                                <FormControl>
                                    <Textarea
                                        placeholder="Adicione anotações técnicas..."
                                        className="text-xs min-h-[70px] resize-none"
                                        {...field}
                                        value={field.value || ""}
                                    />
                                </FormControl>
                            </FormItem>
                        )}
                    />

                    {apiError && <FieldError errors={[apiError]} />}

                    <DialogFooter className="pt-4 border-t border-zinc-100 dark:border-zinc-900 mt-5 gap-2">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={onClose}
                            disabled={isPending}
                            className="h-9 text-xs font-bold"
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="submit"
                            disabled={isPending}
                            className="h-9 text-xs font-bold bg-zinc-950 dark:bg-zinc-50 text-white dark:text-zinc-950"
                        >
                            {isPending ? (
                                <Loader2 className="animate-spin" size={14} />
                            ) : (
                                "Salvar Especificações"
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </Form>
            <ImportCollectionDialog
                open={importOpen}
                onOpenChange={setImportOpen}
                onApply={handleImport}
                edit={{ assetId, current: currentForCollection() }}
            />
        </>
    );
}

export function SystemSpecsEditModal({
    isOpen,
    onClose,
    ...formProps
}: SystemSpecsEditModalProps) {
    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-125 bg-white dark:bg-zinc-950 p-6 border border-zinc-200 dark:border-zinc-800 shadow-xl overflow-y-auto max-h-[90vh]">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-base font-bold text-zinc-900 dark:text-zinc-100">
                        <Cpu className="text-emerald-500" size={18} /> Editar
                        Hardware e Sistema
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        Modifique as configurações de hardware do ativo. Deixe
                        em branco para remover um item.
                    </DialogDescription>
                </DialogHeader>

                <SystemSpecsForm onClose={onClose} {...formProps} />
            </DialogContent>
        </Dialog>
    );
}
