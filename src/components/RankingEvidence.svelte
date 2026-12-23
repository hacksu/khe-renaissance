<script lang="ts">
    import Icon from "@iconify/svelte";
    import { MIN_JUDGES_PER_TEAM, evidenceIsSolid, rankingEvidence, type EvidenceRow } from "judging-core/evidence";

    let { rows, stage }: { rows: EvidenceRow[]; stage: "judging" | "closed" | "final" } = $props();

    const evidence = $derived(rankingEvidence(rows));
    const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    const label = (row: EvidenceRow) => (row.tableNumber ? `${row.name} (#${row.tableNumber})` : row.name);
    const list = (teams: EvidenceRow[]) => teams.map(label).join(", ");
</script>

{#if evidence.started}
    {#if evidenceIsSolid(evidence)}
        <p role="status" class="flex items-center gap-2 text-sm text-offwhite/70 mb-6">
            <Icon icon="mdi:check-circle-outline" class="text-green-400 shrink-0" />
            Every team was compared by at least {MIN_JUDGES_PER_TEAM} judges, and all comparisons connect.
        </p>
    {:else}
        <section aria-labelledby="evidence-heading" class="bg-castle-torchAmber/10 border border-castle-torchAmber/40 rounded-xl p-4 mb-6 text-sm">
            <h2 id="evidence-heading" class="flex items-center gap-2 font-bold text-castle-torchAmber">
                <Icon icon="mdi:alert-outline" class="shrink-0" />
                This ranking needs more evidence
            </h2>
            <ul class="mt-3 space-y-3 text-offwhite/80">
                {#if evidence.groups.length > 0}
                    <li>
                        <p><span class="font-bold text-offwhite">The ranking is split into {evidence.groups.length} separate groups.</span> No judge has compared a team in one group with a team in another, so the order between groups is a guess.</p>
                        {#if stage !== "final"}
                            <p class="mt-1">{stage === "closed" ? "Resume round 1 and send" : "Send"} one judge to a table in each group to connect them.</p>
                        {/if}
                        <details class="mt-1">
                            <summary class="cursor-pointer text-castle-torchAmber">Show groups</summary>
                            <ol class="mt-2 space-y-1">
                                {#each evidence.groups as group, index}
                                    <li><span class="font-bold text-offwhite">Group {index + 1}:</span> {list(group)}</li>
                                {/each}
                            </ol>
                        </details>
                    </li>
                {/if}
                {#if evidence.tooFewJudges.length > 0}
                    <li>
                        <p><span class="font-bold text-offwhite">{count(evidence.tooFewJudges.length, "ranked team was", "ranked teams were")} compared by only 1 judge.</span> One opinion decides {evidence.tooFewJudges.length === 1 ? "its" : "their"} position; aim for at least {MIN_JUDGES_PER_TEAM} judges per team.</p>
                        <details class="mt-1">
                            <summary class="cursor-pointer text-castle-torchAmber">Show teams</summary>
                            <p class="mt-2">{list(evidence.tooFewJudges)}</p>
                        </details>
                    </li>
                {/if}
                {#if evidence.notCompared.length > 0}
                    <li>
                        <p><span class="font-bold text-offwhite">{count(evidence.notCompared.length, "team has", "teams have")} not been compared yet.</span> {evidence.notCompared.length === 1 ? "It is" : "They are"} unranked{stage === "final" ? "" : " and cannot reach the final"}.</p>
                        <details class="mt-1">
                            <summary class="cursor-pointer text-castle-torchAmber">Show teams</summary>
                            <p class="mt-2">{list(evidence.notCompared)}</p>
                        </details>
                    </li>
                {/if}
            </ul>
        </section>
    {/if}
{/if}
