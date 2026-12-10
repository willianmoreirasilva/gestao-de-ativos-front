"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/users/field-error";
import { authClient } from "@/lib/auth-client";
import { type ResetPasswordInput, resetPasswordSchema } from "@/schemas/user";

const fields = [
    { name: "newPassword", label: "Nova senha" },
    { name: "confirmPassword", label: "Confirmar nova senha" },
] as const;

// Códigos do Better Auth traduzidos para o usuário
const AUTH_ERROR_MESSAGES: Record<string, string> = {
    INVALID_TOKEN:
        "Este link de redefinição venceu ou já foi usado. Peça um novo link a um Super Administrador.",
    PASSWORD_TOO_SHORT: "A nova senha é muito curta.",
    PASSWORD_TOO_LONG: "A nova senha é muito longa.",
};

export function ResetPasswordForm({ token }: { token: string }) {
    const router = useRouter();
    const [serverError, setServerError] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();
    const [completed, setCompleted] = useState(false);

    const form = useForm<ResetPasswordInput>({
        resolver: zodResolver(resetPasswordSchema),
        defaultValues: { newPassword: "", confirmPassword: "" },
    });

    const onSubmit = (values: ResetPasswordInput) => {
        setServerError(null);
        startTransition(async () => {
            const { error } = await authClient.resetPassword({
                newPassword: values.newPassword,
                token,
            });

            if (error) {
                setServerError(
                    (error.code && AUTH_ERROR_MESSAGES[error.code]) ||
                        "Não foi possível redefinir a senha. Tente novamente.",
                );
                return;
            }

            setCompleted(true);
            router.push("/login?senha=redefinida");
        });
    };

    const busy = isPending || completed;

    return (
        <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-4"
            noValidate
        >
            {fields.map((field) => {
                const message = form.formState.errors[field.name]?.message;
                const id = `reset-${field.name}`;
                return (
                    <div key={field.name} className="space-y-1.5">
                        <Label htmlFor={id}>
                            {field.label}{" "}
                            <span className="text-destructive">*</span>
                        </Label>
                        <Input
                            id={id}
                            type="password"
                            autoComplete="new-password"
                            autoFocus={field.name === "newPassword"}
                            disabled={busy}
                            aria-invalid={!!message}
                            className={
                                message
                                    ? "border-destructive focus-visible:ring-destructive"
                                    : ""
                            }
                            {...form.register(field.name)}
                        />
                        <FieldError errors={message ? [message] : undefined} />
                    </div>
                );
            })}
            <p className="text-xs text-muted-foreground -mt-2">
                Use pelo menos 8 caracteres.
            </p>

            {serverError && (
                <div
                    role="alert"
                    className="flex items-start gap-3 text-destructive text-sm p-3 bg-destructive/10 rounded-lg border border-destructive/20"
                >
                    <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                    <span>{serverError}</span>
                </div>
            )}

            <Button type="submit" className="w-full gap-2" disabled={busy}>
                {busy ? (
                    <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {completed ? "Redirecionando..." : "Salvando..."}
                    </>
                ) : (
                    "Redefinir senha"
                )}
            </Button>
        </form>
    );
}
