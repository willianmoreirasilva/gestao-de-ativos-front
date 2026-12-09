import { RequirePermission } from "@/components/require-permission";

// Cadastrar departamento: o operador de impressoras só consulta
export default function NewDepartmentLayout({
    children,
}: Readonly<{ children: React.ReactNode }>) {
    return (
        <RequirePermission
            resource="departments"
            action="create"
            message="Você não tem permissão para cadastrar departamentos."
        >
            {children}
        </RequirePermission>
    );
}
