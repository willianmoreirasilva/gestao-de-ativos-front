"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { use, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { authClient } from "@/lib/auth-client";
import { loginErrorMessage } from "@/lib/auth-errors";

type Props = {
    searchParams: Promise<{
        convite?: string;
        senha?: string;
        email?: string;
    }>;
};

export default function LoginPage({ searchParams }: Props) {
    const router = useRouter();
    const params = use(searchParams);
    const inviteAccepted = params.convite === "aceito";
    const passwordReset = params.senha === "redefinida";
    const [email, setEmail] = useState(params.email ?? "");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isPending, setIsPending] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);
        setIsPending(true);

        // Usando o cliente nativo do Better-Auth para fazer o login pelo navegador
        await authClient.signIn.email(
            {
                email,
                password,
                rememberMe: true,
            },
            {
                onRequest: () => {
                    setIsPending(true);
                },
                onSuccess: () => {
                    setIsPending(false);
                    // Redireciona e força o Next.js a revalidar o layout do painel
                    router.push("/dashboard");
                    router.refresh();
                },
                onError: (ctx) => {
                    setIsPending(false);
                    setError(loginErrorMessage(ctx.error));
                },
            },
        );
    }

    return (
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-zinc-950 p-4">
            <div className="w-full max-w-md space-y-6 rounded-xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-col items-center space-y-2 text-center">
                    <div className="relative h-20 w-20 mb-2 flex items-center justify-center rounded-xl">
                        <Image
                            src="/logodi.svg"
                            alt="DI"
                            fill
                            className="object-contain"
                            priority
                        />
                    </div>
                    <h1 className="text-xl font-bold text-zinc-900 dark:text-white">
                        NetManager
                    </h1>
                </div>

                {passwordReset && (
                    <div
                        role="status"
                        className="rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 text-center"
                    >
                        Senha redefinida com sucesso. Entre com a nova senha.
                    </div>
                )}

                {inviteAccepted && (
                    <div
                        role="status"
                        className="rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 text-center"
                    >
                        Conta criada com sucesso. Entre com o seu e-mail e a
                        senha que você acabou de definir.
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-1">
                        <Label htmlFor="email">E-mail</Label>
                        <Input
                            id="email"
                            type="email"
                            placeholder="user@unigran.br"
                            required
                            disabled={isPending}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="password">Senha</Label>
                        <PasswordInput
                            id="password"
                            placeholder="••••••••"
                            required
                            disabled={isPending}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                    </div>

                    {error && (
                        <div
                            role="alert"
                            className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-600 dark:bg-red-950/30 dark:text-red-400 text-center"
                        >
                            {error}
                        </div>
                    )}
                    <Button
                        type="submit"
                        className="w-full bg-primary hover:bg-primary/90 text-white"
                        disabled={isPending}
                    >
                        {isPending
                            ? "Validando credenciais..."
                            : "Entrar no Sistema"}
                    </Button>
                </form>
            </div>
        </div>
    );
}
