"use client";

import { AlertTriangle, Check, X } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import {
    checkHostname,
    checkOrganizationPattern,
    HOSTNAME_MAX_LENGTH,
    renameCommand,
} from "@/lib/computer-hostname";

/** Confere o nome novo e monta o comando de renomear (nada é executado aqui) */
export function HostnameChecker() {
    const [name, setName] = useState("");
    const check = checkHostname(name);
    const command = renameCommand(name);
    // Só aviso: o nome vale para o Windows mesmo fora do padrão da organização
    const patternProblems = check.valid ? checkOrganizationPattern(name) : [];

    return (
        <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
            <label
                htmlFor="novo-hostname"
                className="text-xs font-semibold block"
            >
                Conferir o nome novo
            </label>
            <Input
                id="novo-hostname"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
                placeholder="Ex.: DI-PCWILL"
                className="h-8 max-w-xs font-mono text-xs uppercase"
                autoComplete="off"
            />
            {name !== "" && (
                <ul className="space-y-0.5 text-xs" aria-live="polite">
                    {check.valid ? (
                        <li className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                            <Check size={13} /> Nome válido ({name.length}/
                            {HOSTNAME_MAX_LENGTH} caracteres).
                        </li>
                    ) : (
                        check.problems.map((problem) => (
                            <li
                                key={problem}
                                className="flex items-center gap-1.5 text-destructive"
                            >
                                <X size={13} /> {problem}
                            </li>
                        ))
                    )}
                    {patternProblems.map((problem) => (
                        <li
                            key={problem}
                            className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300"
                        >
                            <AlertTriangle size={13} /> {problem}
                        </li>
                    ))}
                    {check.valid && patternProblems.length === 0 && (
                        <li className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                            <Check size={13} /> Está no padrão da organização.
                        </li>
                    )}
                </ul>
            )}
            {command && (
                <div>
                    <p className="text-xs text-muted-foreground mb-1">
                        Comando para o PowerShell como administrador:
                    </p>
                    <code className="block overflow-x-auto rounded-md bg-background border border-border px-2 py-1.5 font-mono text-xs">
                        {command}
                    </code>
                </div>
            )}
        </div>
    );
}
