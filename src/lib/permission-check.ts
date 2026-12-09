import { type Action, can, type Resource, type Role } from "@/lib/permissions";

export type Permission = { resource: Resource; action: Action };

/** A role tem ao menos uma das permissões? (UX; a API é quem autoriza) */
export function canAny(
    role: Role | null | undefined,
    permissions: Permission | readonly Permission[],
): boolean {
    const list = Array.isArray(permissions)
        ? (permissions as readonly Permission[])
        : [permissions as Permission];
    return list.some((p) => can(role, p.resource, p.action));
}

/** Relatórios: gerais (cameraReports e printerReports são escopos do tipo) */
export const REPORT_PERMISSIONS: readonly Permission[] = [
    { resource: "cameraReports", action: "view" },
    { resource: "printerReports", action: "view" },
];
