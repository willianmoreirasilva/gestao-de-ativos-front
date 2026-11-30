"use client";

import { useState } from "react";

import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    FLOOR_OPTIONS,
    floorOptionValue,
    isBlankLocationValue,
} from "@/lib/location-floor";

// O Select do Radix não aceita item com valor vazio
const NONE = "__none__";

type Props = {
    id?: string;
    name: string;
    /** Valor gravado hoje (pode estar fora da lista) */
    defaultValue?: string | null;
    disabled?: boolean;
};

/**
 * Select de andar. Um valor antigo que corresponde a uma opção ("3º andar")
 * já vem nela; um valor fora da lista ("Mezanino") aparece como opção extra,
 * para continuar como está ou ser trocado.
 */
export function FloorSelect({ id, name, defaultValue, disabled }: Props) {
    const matched = floorOptionValue(defaultValue);
    const legacy =
        !matched && !isBlankLocationValue(defaultValue)
            ? defaultValue!.trim()
            : null;

    const [value, setValue] = useState(matched ?? legacy ?? NONE);

    return (
        <>
            <input
                type="hidden"
                name={name}
                value={value === NONE ? "" : value}
            />
            <Select value={value} onValueChange={setValue} disabled={disabled}>
                <SelectTrigger id={id} className="w-full">
                    <SelectValue placeholder="Selecione o andar" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value={NONE}>Não informado</SelectItem>
                    {legacy && (
                        <SelectItem value={legacy}>
                            {legacy} (valor atual)
                        </SelectItem>
                    )}
                    {FLOOR_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                            {option.label}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </>
    );
}
