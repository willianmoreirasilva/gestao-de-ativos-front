"use server";

import { can } from "@/lib/permissions";
import { departmentService } from "@/services/department";
import { locationService } from "@/services/location";
import { optionsService } from "@/services/options";
import { switchService } from "@/services/switches";
import { userService } from "@/services/user";

/**
 * Agrega dados para preenchimento de formulários e selects em telas de criação/edição
 */
export async function getAssetOptionsAction() {
    try {
        // Operador de impressoras: sem opções de computador nem switches
        // (a API responde 403); só departamentos e locais
        const { data: profile } = await userService.getMyProfile();
        const seesAssets = can(profile?.role, "assets", "view");
        const seesSwitches = can(profile?.role, "networkDevices", "view");
        const [
            processorsRes,
            osRes,
            disksRes,
            departmentsRes,
            locationsRes,
            switchesRes,
        ] = await Promise.all([
            seesAssets
                ? optionsService.getProcessors().catch(() => ({ data: [] }))
                : { data: [] },
            seesAssets
                ? optionsService
                      .getOperatingSystems()
                      .catch(() => ({ data: [] }))
                : { data: [] },
            seesAssets
                ? optionsService.getDisks().catch(() => ({ data: [] }))
                : { data: [] },
            departmentService.getDepartments(1, 1000),
            locationService.getLocations(1, 1000),
            seesSwitches
                ? switchService.getSwitches({ page: 1, limit: 1000 })
                : { data: [] },
        ]);

        return {
            success: true,
            data: {
                processors: processorsRes.data ?? [],
                operatingSystems: osRes.data ?? [],
                disks: disksRes.data ?? [],

                // Mapeia Departamentos
                departments: (departmentsRes.data ?? []).map((dep) => ({
                    id: dep.id,
                    name: dep.name,
                })),

                // Mapeia Locais / Unidades
                units: (locationsRes.data ?? []).map((loc) => ({
                    id: loc.id,
                    name: loc.name,
                })),

                // Mapeia Switches com suporte a múltiplos atributos de nome
                switches: (switchesRes.data ?? []).map((sw) => ({
                    id: sw.id,
                    name:
                        sw.hostname ||
                        sw.model ||
                        sw.asset.ip?.address ||
                        "Switch Sem Nome",
                })),

                users: [],
            },
        };
    } catch (error) {
        console.error("Erro ao agregar opções de formulário:", error);
        return {
            success: false,
            error: "Falha ao carregar opções para o cadastro.",
        };
    }
}
