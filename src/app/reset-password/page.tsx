import { AlertCircle } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { Button } from "@/components/ui/button";

import { ResetPasswordForm } from "./_components/reset-password-form";

export const metadata: Metadata = { title: "Redefinir senha" };

type Props = {
    searchParams: Promise<{ token?: string; error?: string }>;
};

export default async function ResetPasswordPage({ searchParams }: Props) {
    const { token = "", error } = await searchParams;

    // O Better Auth redireciona com ?error=INVALID_TOKEN quando o link venceu
    // ou já foi usado; sem token, o link veio incompleto
    const problem = error
        ? "Este link de redefinição venceu ou já foi usado. Peça um novo link ao Suporte do Sistema."
        : !token
          ? "O link de redefinição está incompleto. Abra novamente o link recebido por e-mail."
          : null;

    return (
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-zinc-950 p-4">
            <div className="w-full max-w-md space-y-6 rounded-xl border border-zinc-200 bg-white p-6 sm:p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-col items-center space-y-2 text-center">
                    <div className="relative h-16 w-16 mb-1">
                        <Image
                            src="/logodi.svg"
                            alt="DI"
                            fill
                            className="object-contain"
                            priority
                        />
                    </div>
                    <h1 className="text-xl font-bold text-zinc-900 dark:text-white">
                        Redefinir senha
                    </h1>
                    {!problem && (
                        <p className="text-sm text-muted-foreground">
                            Escolha uma nova senha para a sua conta.
                        </p>
                    )}
                </div>

                {problem ? (
                    <div className="space-y-4">
                        <div
                            role="alert"
                            className="flex items-start gap-3 text-destructive text-sm p-3 bg-destructive/10 rounded-lg border border-destructive/20"
                        >
                            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                            <span>{problem}</span>
                        </div>
                        <Button asChild variant="outline" className="w-full">
                            <Link href="/login">Ir para o login</Link>
                        </Button>
                    </div>
                ) : (
                    <ResetPasswordForm token={token} />
                )}
            </div>
        </div>
    );
}
