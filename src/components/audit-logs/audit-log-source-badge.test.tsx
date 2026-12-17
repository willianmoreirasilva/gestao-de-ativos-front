// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { AuditLog } from "@/types/audit";

import { AuditLogSourceBadge } from "./audit-log-source-badge";
import { AuditLogTable } from "./audit-log-table";

afterEach(cleanup);

const log = (id: string, details: AuditLog["details"]): AuditLog => ({
    id,
    action: "CREATE",
    entity: "ASSET",
    entityId: id,
    details,
    createdAt: "2026-12-17T10:00:00.000Z",
    user: { id: "u", name: "Ana", email: "ana@x.com" },
});

describe("selo 'via coleta' na auditoria", () => {
    it("aparece só com details.source = coleta", () => {
        const { rerender } = render(
            <AuditLogSourceBadge details={{ source: "coleta" }} />,
        );
        expect(screen.getByText("via coleta")).toBeTruthy();

        rerender(<AuditLogSourceBadge details={{ type: "COMPUTER" }} />);
        expect(screen.queryByText("via coleta")).toBeNull();
        rerender(<AuditLogSourceBadge details={null} />);
        expect(screen.queryByText("via coleta")).toBeNull();
    });

    it("a lista mostra o selo só nos registros da coleta", () => {
        render(
            <AuditLogTable
                isLoading={false}
                logs={[
                    log("1", { type: "COMPUTER", source: "coleta" }),
                    log("2", { type: "COMPUTER" }),
                ]}
            />,
        );
        expect(screen.getAllByText("via coleta")).toHaveLength(1);
    });
});
