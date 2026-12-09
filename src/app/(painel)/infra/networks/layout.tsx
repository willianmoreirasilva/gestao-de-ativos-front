import { RequirePermission } from "@/components/require-permission";

// Redes: sem acesso para o operador de impressoras
export default function NetworksLayout({
    children,
}: Readonly<{ children: React.ReactNode }>) {
    return (
        <RequirePermission
            resource="networks"
            action="view"
            message="Você não tem acesso às redes."
        >
            {children}
        </RequirePermission>
    );
}
