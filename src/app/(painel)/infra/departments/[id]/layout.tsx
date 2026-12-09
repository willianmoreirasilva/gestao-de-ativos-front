import { RequirePermission } from "@/components/require-permission";

// Editar departamento: o operador de impressoras só consulta
export default function EditDepartmentLayout({
    children,
}: Readonly<{ children: React.ReactNode }>) {
    return (
        <RequirePermission
            resource="departments"
            action="update"
            message="Você não tem permissão para editar departamentos."
        >
            {children}
        </RequirePermission>
    );
}
