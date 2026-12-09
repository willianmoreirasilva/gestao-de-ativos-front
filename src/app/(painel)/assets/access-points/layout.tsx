import { RequirePermission } from "@/components/require-permission";

// Operador de impressoras não vê outros tipos de ativo (a API responde 404)
export default function AccessPointsLayout({
    children,
}: Readonly<{ children: React.ReactNode }>) {
    return (
        <RequirePermission
            resource="assets"
            action="view"
            message="Você não tem acesso aos access points."
        >
            {children}
        </RequirePermission>
    );
}
