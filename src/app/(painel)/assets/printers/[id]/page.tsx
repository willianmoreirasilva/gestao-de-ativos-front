import { ShieldAlert } from "lucide-react";
import type { Metadata } from "next";

import { AssetTechnicalCard } from "@/components/assets/shared/asset-technical-card";
import { BackButton } from "@/components/users/back-button";
import { PageTitle } from "@/components/users/page-title";
import { can } from "@/lib/permissions";
import { getAssetById } from "@/services/assets";
import { departmentService } from "@/services/department";
import { locationService } from "@/services/location";
import { switchService } from "@/services/switches";
import { userService } from "@/services/user";

export const metadata: Metadata = { title: "Impressora" };

interface Props {
    params: Promise<{ id: string }>;
}

export default async function PrinterDetailsPage({ params }: Props) {
    const { id } = await params;
    const { data: profile } = await userService.getMyProfile();
    // Operador de impressoras não vê switches (a API responde 403)
    const seesSwitches = can(profile?.role, "networkDevices", "view");

    const [assetResult, departmentsRes, locationsRes, switchesRes] =
        await Promise.all([
            getAssetById(id),
            departmentService.getDepartments(1, 1000),
            locationService.getLocations(1, 1000),
            seesSwitches
                ? switchService.getSwitches({ page: 1, limit: 100 })
                : { data: [] },
        ]);

    const asset = assetResult?.data;
    const error = assetResult?.error;

    if (error || !asset) {
        return (
            <div className="space-y-6">
                <PageTitle title="Ficha Técnica" leftSide={<BackButton />} />
                <div className="p-6 text-center text-destructive font-medium border border-destructive/20 bg-destructive/5 rounded-xl flex items-center justify-center gap-2">
                    <ShieldAlert size={18} /> {error || "Ativo não encontrado."}
                </div>
            </div>
        );
    }

    const options = {
        departments: departmentsRes?.data || [],
        locations: locationsRes?.data || [],
        switches: (switchesRes.data || []).map((sw) => ({
            id: sw.id,
            name: `${sw.hostname || sw.model} (${sw.vendor || "Genérico"})`.trim(),
        })),
    };

    const printerName = asset.printer?.model || "Impressora Sem Nome";

    return (
        <div className="space-y-6 max-w-6xl mx-auto p-4 pb-12">
            <PageTitle
                title={`Ficha: ${printerName}`}
                leftSide={<BackButton />}
            />

            <AssetTechnicalCard mode="view" asset={asset} options={options} />
        </div>
    );
}
