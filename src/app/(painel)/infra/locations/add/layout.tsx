import { RequirePermission } from "@/components/require-permission";

// Cadastrar local: o operador de impressoras só consulta
export default function NewLocationLayout({
    children,
}: Readonly<{ children: React.ReactNode }>) {
    return (
        <RequirePermission
            resource="locations"
            action="create"
            message="Você não tem permissão para cadastrar locais."
        >
            {children}
        </RequirePermission>
    );
}
