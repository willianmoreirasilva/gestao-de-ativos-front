import type { Metadata } from "next";

import { RequirePermission } from "@/components/require-permission";

export const metadata: Metadata = { title: "Coleta de computador" };

// Ajuda de quem cadastra computador (a rota de coleta usa assets.create)
export default function Layout({ children }: { children: React.ReactNode }) {
    return (
        <RequirePermission
            resource="assets"
            action="create"
            message="Você não tem permissão para cadastrar computadores."
        >
            {children}
        </RequirePermission>
    );
}
