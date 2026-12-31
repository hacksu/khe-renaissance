import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { bulkEmailRun, startBulkEmail } from "./bulk-email";

const errors = spyOn(console, "error").mockImplementation(() => {});
afterEach(() => errors.mockClear());

describe("bulk email", () => {
    test("sends one at a time, retries a temporary failure and counts permanent ones", async () => {
        const delivered: string[] = [];
        const tries = new Map<string, number>();
        let active = 0;
        await startBulkEmail("mixed", ["ok", "flaky", "broken", "last"], async (to) => {
            expect(++active).toBe(1);
            tries.set(to, (tries.get(to) ?? 0) + 1);
            await Promise.resolve();
            active--;
            if (to === "broken" || (to === "flaky" && tries.get(to) === 1)) throw new Error("quota");
            delivered.push(to);
        }, { pauseMs: 0 });
        expect(delivered).toEqual(["ok", "flaky", "last"]);
        expect(tries.get("broken")).toBe(3);
        expect(bulkEmailRun("mixed")).toEqual({ total: 4, sent: 3, failed: 1, running: false });
    });

    test("a second click during a run sends nothing twice", async () => {
        const delivered: string[] = [];
        const send = async (to: string) => { delivered.push(to); };
        const first = startBulkEmail("double", ["a", "b"], send, { pauseMs: 1 });
        expect(startBulkEmail("double", ["a", "b"], send, { pauseMs: 1 })).toBeNull();
        expect(bulkEmailRun("double")?.running).toBe(true);
        await first;
        expect(delivered).toEqual(["a", "b"]);
    });

    test("reports nothing before the first run", () => {
        expect(bulkEmailRun("never")).toBeNull();
    });
});
