<script lang="ts">
    import Icon from "@iconify/svelte";
    import { enhance } from "$app/forms";
    import { Submission } from "$lib/submission.svelte";

    let { data, form } = $props();

    const submission = new Submission();
    const problem = $derived(submission.problem ?? form?.message);
    const comparison = $derived(data.comparison);
    const criteria = $derived(data.criteria);

    const projectA = $derived(comparison.projectA);
    const projectB = $derived(comparison.projectB);

    let currentIndex = $state(0);
    let selections: Record<string, string> = $state({});
    let showReview = $state(false);
    let returnToReview = false;
    let advanceTimer: ReturnType<typeof setTimeout> | undefined;
    const ADVANCE_DELAY_MS = 250;

    $effect(() => () => clearTimeout(advanceTimer));

    const criterion = $derived(criteria[currentIndex]);
    const isFirst = $derived(currentIndex === 0);
    const isLast = $derived(currentIndex === criteria.length - 1);
    const currentAnswered = $derived(!!selections[criterion?.id]);
    const allAnswered = $derived(criteria.every((c) => !!selections[c.id]));

    function selectOption(value: string) {
        selections[criterion.id] = value;
        clearTimeout(advanceTimer);
        advanceTimer = setTimeout(() => {
            if (returnToReview) {
                returnToReview = false;
                showReview = true;
            } else {
                next();
            }
        }, ADVANCE_DELAY_MS);
    }

    function prev() {
        clearTimeout(advanceTimer);
        returnToReview = false;
        if (!isFirst) currentIndex--;
    }

    function next() {
        if (isLast) {
            showReview = true;
        } else {
            currentIndex++;
        }
    }

    function getSelectionLabel(criterionId: string): string {
        const val = selections[criterionId];
        if (!val) return '-';
        if (val === 'A') return projectA.name;
        if (val === 'B') return projectB.name;
        return val;
    }
</script>

<div class="max-w-md mx-auto p-4 flex flex-col min-h-screen">
    <div class="mb-4 mt-2">
        <a href="/judge" class="flex w-fit items-center gap-1 text-sm font-medium text-white/60 hover:text-white mb-3"><Icon icon="mdi:arrow-left" /> Dashboard</a>
        <h1 class="text-xl font-bold text-white mb-1">Compare Projects</h1>
        <p class="text-white/60 text-sm">
            {projectA.name} {projectA.tableNumber ? `(Table #${projectA.tableNumber})` : ''} vs {projectB.name} {projectB.tableNumber ? `(Table #${projectB.tableNumber})` : ''}
        </p>
    </div>

    {#if problem}
        <div role="alert" class="bg-red-500/20 border border-red-500/30 rounded-xl p-3 text-red-200 text-sm mb-4">
            {problem}
        </div>
    {/if}

    {#if !showReview}
        <div class="flex-1 flex flex-col">
            <div class="flex gap-1 mb-6">
                {#each criteria as c, i}
                    <div class="h-1 flex-1 rounded-full {i === currentIndex ? 'bg-white' : selections[c.id] ? 'bg-white/40' : 'bg-white/10'}"></div>
                {/each}
            </div>

            <div class="bg-white/10 rounded-xl p-5 border border-white/10 flex-1 flex flex-col gap-5">
                <div>
                    <p class="text-xs font-bold uppercase tracking-widest text-white/50">
                        Category {currentIndex + 1} of {criteria.length}
                    </p>
                    <p class="text-2xl font-bold text-white mt-1">{criterion.name}</p>
                    <p class="text-white/60 text-sm mt-1">{criterion.description || 'Which project was stronger?'}</p>
                </div>

                <div class="space-y-3">
                    {#each [{ value: 'A', project: projectA }, { value: 'B', project: projectB }] as { value, project }}
                        <button
                            type="button"
                            aria-pressed={selections[criterion.id] === value}
                            onclick={() => selectOption(value)}
                            class="w-full py-4 px-5 rounded-xl text-left font-bold text-lg transition-all active:scale-[0.98] border-2 {selections[criterion.id] === value ? 'bg-white text-castle-skyDeep border-white' : 'bg-white/10 text-white border-white/10 hover:bg-white/20'}"
                        >
                            {project.name}
                            {#if project.tableNumber}
                                <span class="text-sm font-normal opacity-60 ml-2">Table #{project.tableNumber}</span>
                            {/if}
                        </button>
                    {/each}
                </div>

                <div class="flex gap-3 mt-auto pt-2">
                    <button
                        type="button"
                        onclick={prev}
                        disabled={isFirst}
                        class="flex items-center justify-center gap-1 flex-1 py-3 px-4 bg-white/10 text-white font-bold rounded-xl transition-all active:scale-[0.98] hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                        <Icon icon="mdi:arrow-left" /> Prev
                    </button>
                    <button
                        type="button"
                        onclick={next}
                        disabled={!currentAnswered}
                        class="flex items-center justify-center gap-1 flex-1 py-3 px-4 font-bold rounded-xl transition-all active:scale-[0.98] disabled:opacity-30 disabled:cursor-not-allowed {isLast ? 'bg-white text-castle-skyDeep' : 'bg-white/20 text-white hover:bg-white/30'}"
                    >
                        {isLast ? 'Review' : 'Next'} <Icon icon="mdi:arrow-right" />
                    </button>
                </div>
            </div>
        </div>

    {:else}
        <div class="flex-1 flex flex-col gap-4">
            <div class="bg-white/10 rounded-xl p-5 border border-white/10">
                <h2 class="text-lg font-bold text-white">Review Your Selections</h2>
                <p class="text-white/50 text-sm mb-3">Tap a row to change it.</p>
                <div>
                    {#each criteria as c}
                        <button
                            type="button"
                            onclick={() => { returnToReview = true; showReview = false; currentIndex = criteria.indexOf(c); }}
                            class="w-full flex items-center justify-between gap-4 py-3 border-b border-white/10 last:border-0 text-left hover:bg-white/5"
                        >
                            <span class="text-white/60 text-sm">{c.name}</span>
                            <span class="font-medium text-white text-sm text-right">{getSelectionLabel(c.id)}</span>
                        </button>
                    {/each}
                </div>
            </div>

            <form method="POST" action="?/submit" use:enhance={submission.submit()} class="flex flex-col gap-4">
                {#each criteria as c}
                    <input type="hidden" name="result_{c.id}" value={selections[c.id] ?? ''} />
                {/each}

                <div class="flex gap-3">
                    <button
                        type="button"
                        onclick={() => showReview = false}
                        class="flex items-center gap-1 py-3.5 px-4 bg-white/10 text-white/70 font-bold rounded-xl transition-all hover:bg-white/20"
                    >
                        <Icon icon="mdi:arrow-left" /> Back
                    </button>
                    <button
                        type="submit"
                        disabled={!allAnswered || submission.sending}
                        class="flex-1 py-3.5 px-6 bg-white text-castle-skyDeep font-bold rounded-xl transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        {submission.sending ? "Submitting..." : "Submit Comparison"}
                    </button>
                </div>
            </form>
        </div>
    {/if}
</div>
