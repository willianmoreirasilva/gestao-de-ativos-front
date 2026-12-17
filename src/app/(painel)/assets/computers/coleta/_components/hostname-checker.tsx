"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import {
    checkHostname,
    HOSTNAME_MAX_LENGTH,
    renameCommand,
} from "@/lib/computer-hostname";

/** Confere o nome novo e monta o comando de renomear (nada é executado aqui) */
export function HostnameChecker() {
    const [name, setName] = useState("");
    const check = checkHostname(name);
    const command = renameCommand(name);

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
                placeholder="Ex.: TI-0042"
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
