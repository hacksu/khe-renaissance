<script lang="ts">
    import { onMount, onDestroy } from 'svelte';
    import Icon from '@iconify/svelte';
    import { enhance } from "$app/forms";
    import { Submission } from "$lib/submission.svelte";

    let { data, form } = $props();

    const submission = new Submission();
    const problem = $derived(submission.problem ?? form?.message);
    const visit = $derived(data.visit);
    const timePerTable = $derived(data.timePerTable);

    const project = $derived(visit.project);
    const startedAt = $derived(visit.startedAt ? new Date(visit.startedAt) : new Date());

    let elapsed = $state(0);
    let intervalId: ReturnType<typeof setInterval>;

    onMount(() => {
        elapsed = Math.floor((Date.now() - startedAt.getTime()) / 1000);
        intervalId = setInterval(() => {
            elapsed = Math.floor((Date.now() - startedAt.getTime()) / 1000);
        }, 1000);
    });

    onDestroy(() => {
        clearInterval(intervalId);
    });

    function formatTime(seconds: number): string {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return `${m}:${String(s).padStart(2, '0')}`;
    }

    const timerColor = $derived(
        timePerTable === null ? 'text-white'
        : elapsed / (timePerTable * 60) < 0.5 ? 'text-green-400'
        : elapsed / (timePerTable * 60) < 1.0 ? 'text-yellow-400'
        : 'text-red-400'
    );
</script>

<div class="max-w-md mx-auto p-4 flex flex-col min-h-screen">
    <div class="mb-6 mt-2">
        <a href="/judge" class="flex w-fit items-center gap-1 text-sm font-medium text-white/60 hover:text-white mb-4"><Icon icon="mdi:arrow-left" /> Dashboard</a>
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

    <div class="bg-white/10 rounded-xl p-6 border border-white/10 mb-6 text-center">
        <p class="text-xs font-bold uppercase tracking-widest text-white/50 mb-2">Time at Table</p>
        <p class="text-6xl font-mono font-bold {timerColor}">
            {formatTime(elapsed)}
        </p>
        {#if timePerTable !== null}
            <p class="text-white/40 text-sm mt-2">{timePerTable} min allotted</p>
        {/if}
    </div>

    {#if data.hasPrevious}
        <p class="text-white/60 text-sm mb-6">After your feedback, you'll compare this project with your most recent completed table.</p>
    {/if}

    <form method="POST" action="?/end">
        <button
            type="submit"
            class="w-full py-4 px-6 bg-white text-castle-skyDeep font-bold rounded-xl text-lg transition-all active:scale-[0.98] hover:bg-white/90"
        >
            End Judging
        </button>
    </form>
    <form method="POST" action="?/missing" class="mt-3" use:enhance={submission.submit(() => 'Report this team as not at their table and move on?')}>
        <button type="submit" class="w-full py-2 text-sm text-white/60 hover:text-white">Team not here</button>
    </form>
</div>
