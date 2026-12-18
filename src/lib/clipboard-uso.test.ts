import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return files(path);
        return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
    });
}

describe("área de transferência", () => {
    it("só src/lib/clipboard.ts usa navigator.clipboard (em HTTP ele não existe)", () => {
        const usando = files(join(process.cwd(), "src")).filter((f) =>
            readFileSync(f, "utf8").includes("navigator.clipboard.writeText"),
        );
        expect(usando.map((f) => f.replace(process.cwd() + "/", ""))).toEqual([
            "src/lib/clipboard.ts",
        ]);
    });
});
