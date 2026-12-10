import { describe, expect, it } from "vitest";

import type { UserRole } from "@/schemas/user";

import { canResetPassword } from "./user-roles";

const ROLES: UserRole[] = [
    "SUPERADM",
    "ADMIN",
    "USER",
    "CAM_OPERATOR",
    "PRINTER_OPERATOR",
];

describe("canResetPassword", () => {
    const target = { id: "alvo", isActive: true };

    it("só o SUPERADM redefine a senha de outro usuário", () => {
        for (const role of ROLES) {
            expect(canResetPassword({ id: "eu", role }, target)).toBe(
                role === "SUPERADM",
            );
        }
    });

    it("vale para qualquer role de destino, inclusive outro SUPERADM", () => {
        // O alvo só entra pelo id e pelo status: a role dele não restringe
        expect(canResetPassword({ id: "eu", role: "SUPERADM" }, target)).toBe(
            true,
        );
    });

    it("não vale para a própria conta", () => {
        expect(
            canResetPassword(
                { id: "eu", role: "SUPERADM" },
                { id: "eu", isActive: true },
            ),
        ).toBe(false);
    });

    it("não vale para usuário inativo", () => {
        expect(
            canResetPassword(
                { id: "eu", role: "SUPERADM" },
                { id: "alvo", isActive: false },
            ),
        ).toBe(false);
    });
});
