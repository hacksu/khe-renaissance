<script lang="ts">
    import Icon from "@iconify/svelte";
    import { enhance } from "$app/forms";
    import { Submission } from "$lib/submission.svelte";

    let { data, form } = $props();

    const submission = new Submission();
    const problem = $derived(submission.problem ?? form?.message);
    const final = $derived(data.final);
    const PLACE_LABELS = ['1st place', '2nd place', '3rd place'];

    let picks = $state<string[]>([]);
    let watchedAll = $state(false);
    const complete = $derived(
        picks.filter(Boolean).length === final.places && new Set(picks.filter(Boolean)).size === final.places
    );
    const nameOf = (id: string) => final.finalists.find((f) => f.id === id)?.name ?? '';

    function choose(place: number, projectId: string) {
        picks = picks.map((id, i) => (i !== place && id === projectId ? '' : id));
        picks[place] = projectId;
    }
</script>

<div class="max-w-md mx-auto p-4 flex flex-col min-h-screen">
    <div class="mb-6 mt-2">
        <a href="/judge" class="flex w-fit items-center gap-1 text-sm font-medium text-white/60 hover:text-white mb-3"><Icon icon="mdi:arrow-left" /> Dashboard</a>
        <h1 class="text-2xl font-bold text-white mb-1">Final Vote</h1>
        <p class="text-white/60 text-sm">Your vote is private. Pick your top {final.places} from the finalists you watched.</p>
    </div>

    {#if problem}
        <div role="alert" class="bg-red-500/20 border border-red-500/30 rounded-xl p-3 text-red-200 text-sm mb-4">
            {problem}
        </div>
    {/if}

    {#if final.myVotes.length > 0}
        <div class="bg-white/10 rounded-xl p-5 border border-white/10 space-y-3">
            <p class="text-xl font-bold text-white">Your vote is in.</p>
            <ol class="space-y-1 text-white/80">
                {#each final.myVotes as vote}
                    <li>{PLACE_LABELS[vote.place - 1]}: {nameOf(vote.projectId)}</li>
                {/each}
            </ol>
        </div>
    {:else if !final.votingOpen}
        <div class="bg-white/10 rounded-xl p-5 border border-white/10">
            <p class="text-xl font-bold text-white">Voting is not open yet.</p>
            <p class="text-white/60 text-sm mt-1">Staff open voting after the last finalist presents.</p>
        </div>
    {:else}
        <form
            method="POST"
            action="?/vote"
            class="flex flex-col gap-6"
            use:enhance={submission.submit(() => `Submit ${picks.map(nameOf).join(', ')}? You cannot change your vote.`)}
        >
            {#each PLACE_LABELS.slice(0, final.places) as label, place}
                <fieldset class="space-y-2">
                    <legend class="font-bold text-white mb-2">{label}</legend>
                    <input type="hidden" name="place_{place + 1}" value={picks[place] ?? ''} />
                    {#each final.finalists as finalist}
                        {@const chosenElsewhere = picks.some((id, i) => i !== place && id === finalist.id)}
                        <button
                            type="button"
                            aria-pressed={picks[place] === finalist.id}
                            onclick={() => choose(place, finalist.id)}
                            class="w-full py-3 px-4 rounded-xl text-left font-bold transition-all active:scale-[0.98] border-2 {picks[place] === finalist.id ? 'bg-white text-castle-skyDeep border-white' : chosenElsewhere ? 'bg-white/5 text-white/40 border-white/5' : 'bg-white/10 text-white border-white/10 hover:bg-white/20'}"
                        >
                            {finalist.name}
                            {#if finalist.tableNumber}<span class="text-sm font-normal opacity-60 ml-2">Table #{finalist.tableNumber}</span>{/if}
                        </button>
                    {/each}
                </fieldset>
            {/each}

            <label class="flex items-start gap-3 p-3 bg-white/5 rounded-xl border border-white/10 cursor-pointer">
                <input type="checkbox" name="watchedAll" bind:checked={watchedAll} class="w-5 h-5 mt-0.5 rounded accent-white cursor-pointer" />
                <span class="text-white">I watched every finalist presentation.</span>
            </label>

            <button
                type="submit"
                disabled={!complete || !watchedAll || submission.sending}
                class="w-full py-4 px-6 bg-white text-castle-skyDeep font-bold rounded-xl text-lg transition-all active:scale-[0.98] hover:bg-white/90 disabled:opacity-40 disabled:cursor-not-allowed"
            >
                {submission.sending ? "Submitting..." : "Submit Vote"}
            </button>
        </form>
    {/if}
</div>
