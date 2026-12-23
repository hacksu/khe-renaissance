import { applyAction } from "$app/forms";
import { invalidateAll } from "$app/navigation";
import type { SubmitFunction } from "@sveltejs/kit";
import { tick } from "svelte";

const UNREACHABLE = "Could not reach the server. Your answers are still here. Check your connection and try again.";

export class Submission {
    sending = $state(false);
    problem = $state<string | null>(null);

    private report = async (problem: string) => {
        this.problem = problem;
        await tick();
        document.querySelector('[role="alert"]')?.scrollIntoView({ block: "center", behavior: "smooth" });
    };

    submit = (confirmation?: () => string): SubmitFunction => ({ cancel }) => {
        if (this.sending || (confirmation && !confirm(confirmation()))) {
            cancel();
            return;
        }
        this.sending = true;
        this.problem = null;
        return async ({ result }) => {
            if (result.type === "redirect") {
                window.addEventListener("pageshow", () => (this.sending = false), { once: true });
                window.location.assign(result.location);
                return;
            }
            this.sending = false;
            if (result.type === "error") {
                await this.report(UNREACHABLE);
                return;
            }
            await applyAction(result);
            if (result.type === "failure") {
                if (result.status === 409) await invalidateAll();
                await this.report(typeof result.data?.message === "string" ? result.data.message : "Please sign in again.");
            }
        };
    };
}
