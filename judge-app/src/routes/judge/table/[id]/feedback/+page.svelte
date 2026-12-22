<script lang="ts">
    import Icon from '@iconify/svelte';
    import { enhance } from "$app/forms";
    import { Submission } from "$lib/submission.svelte";
    import { untrack } from 'svelte';

    let { data, form } = $props();

    const submission = new Submission();
    const problem = $derived(submission.problem ?? form?.message);
    const visit = $derived(data.visit);
    const optionalCriteria = $derived(data.optionalCriteria);
    const project = $derived(visit.project);

    let feedback = $state(untrack(() => form?.feedback ?? ''));
    let attempted = $state<Record<string, boolean>>({});
    let categoryScores = $state<Record<string, number>>({});
    let trackFitScore = $state<number | null>(null);
    let themeAttempted = $state(false);
    let themeScore = $state<number | null>(null);

    const unrated = $derived([
        ...optionalCriteria.filter((c) => attempted[c.id] && categoryScores[c.id] == null).map((c) => c.name),
        ...(project.trackId && trackFitScore === null ? ['Track Fit'] : []),
        ...(themeAttempted && themeScore === null ? ['Theme'] : [])
    ]);
    const canSubmit = $derived(feedback.trim().length > 0 && unrated.length === 0);

    const RATING_OPTIONS = [1, 2, 3, 4, 5];
</script>

{#snippet ratingRow(selected: number | null | undefined, choose: (n: number) => void)}
    <div class="flex gap-2">
        {#each RATING_OPTIONS as n}
            <button
                type="button"
                aria-pressed={selected === n}
                onclick={() => choose(n)}
                class="flex-1 py-3 rounded-xl font-bold text-lg border-2 transition-all active:scale-[0.98] {selected === n ? 'bg-white text-castle-skyDeep border-white' : 'bg-white/10 text-white border-white/10 hover:bg-white/20'}"
            >
                {n}
            </button>
        {/each}
    </div>
{/snippet}

<div class="max-w-md mx-auto p-4 flex flex-col min-h-screen">
    <div class="mb-6 mt-2">
        <a href="/judge/table/{visit.id}" class="flex w-fit items-center gap-1 text-sm font-medium text-white/60 hover:text-white mb-4"><Icon icon="mdi:arrow-left" /> Back to timer</a>
        <h1 class="text-2xl font-bold text-white mb-1">{project.name}</h1>
        {#if project.tableNumber}
            <p class="text-white/60 text-lg">Table #{project.tableNumber}</p>
        {/if}
    </div>

    {#if problem}
        <div role="alert" class="bg-red-500/20 border border-red-500/30 rounded-xl p-3 text-red-200 text-sm mb-4">
            {problem}
        </div>
    {/if}

    <form method="POST" action="?/submit" use:enhance={submission.submit()} class="flex flex-col flex-1 gap-6">
        <input type="hidden" name="shownTrackId" value={project.trackId ?? ''} />
        <div class="space-y-2">
            <label for="feedback" class="block font-bold text-white">
                Feedback for this team <span class="text-white/50">(required)</span>
            </label>
            <textarea
                id="feedback"
                name="feedback"
                bind:value={feedback}
                rows="6"
                placeholder="Share your observations about this project's presentation, demo, and team..."
                class="w-full p-4 bg-white/5 border border-white/10 rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-white/20 placeholder:text-white/30 text-white"
            ></textarea>
        </div>

        {#if optionalCriteria.length > 0}
            <div class="space-y-3">
                <div>
                    <p class="font-bold text-white">Optional Categories</p>
                    <p class="text-white/50 text-sm mt-0.5">Check any categories this team attempted, then rate them</p>
                </div>
                {#each optionalCriteria as criterion}
                    <div class="space-y-2">
                        <label class="flex items-center gap-3 p-3 bg-white/5 rounded-xl border border-white/10 cursor-pointer hover:bg-white/10 transition-colors">
                            <input
                                type="checkbox"
                                bind:checked={attempted[criterion.id]}
                                class="w-5 h-5 rounded accent-white cursor-pointer"
                            />
                            <span class="text-white font-medium">{criterion.name}</span>
                        </label>
                        {#if attempted[criterion.id]}
                            <input type="hidden" name="category_{criterion.id}" value={categoryScores[criterion.id] ?? ''} />
                            <p class="text-white/50 text-sm">How well? (1-5)</p>
                            {@render ratingRow(categoryScores[criterion.id], (n) => (categoryScores[criterion.id] = n))}
                        {/if}
                    </div>
                {/each}
            </div>
        {/if}

        {#if project.trackId}
            <div class="space-y-2">
                <input type="hidden" name="trackFitScore" value={trackFitScore ?? ''} />
                <p class="font-bold text-white">Track Fit{#if project.Track}: {project.Track.name}{/if}</p>
                <p class="text-white/50 text-sm mt-0.5">1 is tangential, 5 is core.</p>
                {@render ratingRow(trackFitScore, (n) => (trackFitScore = n))}
            </div>
        {/if}

        <div class="space-y-3">
            <p class="font-bold text-white">Theme</p>
            <label class="flex items-center gap-3 p-3 bg-white/5 rounded-xl border border-white/10 cursor-pointer hover:bg-white/10 transition-colors">
                <input
                    type="checkbox"
                    name="themeAttempted"
                    bind:checked={themeAttempted}
                    class="w-5 h-5 rounded accent-white cursor-pointer"
                />
                <span class="text-white font-medium">This team engaged with the theme</span>
            </label>

            {#if themeAttempted}
                <div class="space-y-2">
                    <input type="hidden" name="themeScore" value={themeScore ?? ''} />
                    <p class="text-white/50 text-sm">How well? (1-5)</p>
                    {@render ratingRow(themeScore, (n) => (themeScore = n))}
                </div>
            {/if}
        </div>

        <div class="space-y-2">
            <button
                type="submit"
                disabled={!canSubmit || submission.sending}
                class="w-full py-4 px-6 bg-white text-castle-skyDeep font-bold rounded-xl text-lg transition-all active:scale-[0.98] hover:bg-white/90 disabled:opacity-40 disabled:cursor-not-allowed"
            >
                {submission.sending ? "Submitting..." : "Submit Feedback"}
            </button>
            {#if feedback.trim().length === 0}
                <p class="text-white/60 text-sm text-center">Write feedback for the team to submit.</p>
            {:else if unrated.length > 0}
                <p class="text-white/60 text-sm text-center">Rate {unrated.join(', ')} to submit.</p>
            {/if}
        </div>
    </form>
</div>
