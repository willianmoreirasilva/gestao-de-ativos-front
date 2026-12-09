import { RequirePermission } from "@/components/require-permission";

// Editar local: o operador de impressoras só consulta
export default function EditLocationLayout({
    children,
}: Readonly<{ children: React.ReactNode }>) {
    return (
        <RequirePermission
            resource="locations"
            action="update"
            message="Você não tem permissão para editar locais."
        >
            {children}
        </RequirePermission>
    );
}
