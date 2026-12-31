<script lang="ts">
    import { page } from "$app/stores";
    import { enhance } from "$app/forms";
    import { Submission } from "$lib/submission.svelte";
    import Icon from "@iconify/svelte";
    import AutoRefresh from "$lib/AutoRefresh.svelte";

    let { data, form } = $props();

    const submission = new Submission();
    const problem = $derived(submission.problem ?? form?.message);
    const judgeName = $derived($page.data.session?.user?.name || "Judge");
    const visit = $derived(data.visit);
    const judgeTrack = $derived(data.judgeTrack);

</script>

<AutoRefresh every={data.serverBusy ? 3_000 : 15_000} />

<div class="max-w-md mx-auto p-4 flex flex-col min-h-screen">
    <div class="mb-6 mt-2">
        <h1 class="text-2xl font-bold text-white mb-1">Judging Dashboard</h1>
        <p class="text-white/80">Welcome, {judgeName}</p>
        {#if judgeTrack}
            <p class="text-castle-torchAmber font-bold mt-2">Judging track: {judgeTrack.name}</p>
        {/if}
    </div>

    {#if problem}
        <div role="alert" class="bg-red-500/20 border border-red-500/30 rounded-xl p-3 text-red-200 text-sm mb-4">
            {problem}
        </div>
    {/if}

    {#if data.pendingComparisonId}
        <div class="mb-6 rounded-xl border border-castle-torchAmber/60 p-5 space-y-3">
            <p class="text-xl font-bold text-white">{data.final ? 'Finish your round 1 comparison.' : 'You have an unfinished comparison.'}</p>
            <p class="text-white/60 text-sm">Your comparisons decide the ranking.</p>
            <a
                href="/judge/compare/{data.pendingComparisonId}"
                class="flex items-center justify-center gap-2 w-full py-3.5 px-6 bg-white text-castle-skyDeep font-bold rounded-xl transition-all active:scale-[0.98] hover:bg-white/90"
            >
                Finish comparison <Icon icon="mdi:arrow-right" />
            </a>
        </div>
    {/if}

    {#if visit}
        <div class="mb-6">
            <h2 class="text-xs font-bold uppercase tracking-widest text-white/50 mb-3">Your Next Table</h2>
            <div class="bg-white/10 rounded-xl p-5 border border-white/10 space-y-4">
                <div>
                    <p class="text-3xl font-bold text-white">{visit.project.name}</p>
                    {#if visit.project.tableNumber}
                        <p class="text-white/60 mt-1 text-lg">Table #{visit.project.tableNumber}</p>
                    {/if}
                    {#if judgeTrack && visit.project.trackId !== judgeTrack.id}
                        <p class="text-white/60 text-sm mt-3">This table is from another track: your track's remaining teams are judged or busy.</p>
                    {/if}
                </div>

                {#if data.busy}
                    <div class="text-castle-torchAmber text-sm space-y-2" role="status">
                        <p class="font-bold">This table is busy. Please wait.</p>
                        {#if data.busy.status === 'assigned'}
                            <p>Another judge is heading here.{#if data.expectedMinutes !== null} Allow about {data.expectedMinutes} min for their visit after they arrive.{/if}</p>
                        {:else if data.expectedMinutes === null}
                            <p>Another judge is still judging this team.</p>
                        {:else if data.expectedMinutes === 0}
                            <p>The other judge is over their allotted time. Wait until they finish.</p>
                        {:else}
                            <p>About {data.expectedMinutes} min left in the other judge's allotted time. They may need longer.</p>
                        {/if}
                        <p class="text-white/60">Your table may change if a suitable one frees up.</p>
                    </div>
                {/if}
                {#if visit.status === 'active'}
                    <a
                        href="/judge/table/{visit.id}"
                        class="flex items-center justify-center gap-2 w-full py-3.5 px-6 bg-white text-castle-skyDeep font-bold rounded-xl transition-all active:scale-[0.98] hover:bg-white/90"
                    >
                        Continue Judging <Icon icon="mdi:arrow-right" />
                    </a>
                {:else}
                    <form method="POST" action="?/start" use:enhance={submission.submit()}>
                        <input type="hidden" name="visitId" value={visit.id} />
                        <button
                            type="submit"
                            disabled={!!data.busy || submission.sending}
                            class="flex items-center justify-center gap-2 w-full py-3.5 px-6 bg-white text-castle-skyDeep font-bold rounded-xl transition-all active:scale-[0.98] hover:bg-white/90 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            {data.busy ? 'Waiting for table' : 'Start Judging'} <Icon icon="mdi:arrow-right" />
                        </button>
                    </form>
                {/if}
                {#if !data.busy}
                    <form method="POST" action="?/missing" use:enhance={submission.submit(() => 'Report this team as not at their table and move on?')}>
                        <input type="hidden" name="visitId" value={visit.id} />
                        <button type="submit" class="w-full text-sm text-white/60 hover:text-white py-2">Team not here</button>
                    </form>
                {/if}
            </div>
        </div>
    {:else if data.serverBusy}
        <div class="flex-1 flex flex-col items-center justify-center text-center" role="status">
            <p class="font-bold text-white text-lg">Server busy, retrying</p>
            <p class="text-white/60 text-sm mt-1">Many judges are checking in at once.</p>
        </div>
    {:else if data.final}
        <div class="bg-white/10 rounded-xl p-5 border border-white/10 space-y-3">
            <h2 class="text-xs font-bold uppercase tracking-widest text-white/50">Final</h2>
            {#if !data.final.started}
                <p class="text-xl font-bold text-white">Waiting for round 1 to finish.</p>
            {:else if data.final.myVotes.length > 0}
                <p class="text-xl font-bold text-white">Your vote is in.</p>
                <p class="text-white/60 text-sm">Thanks for judging. Staff will announce the winners.</p>
            {:else if data.final.votingOpen}
                <p class="text-xl font-bold text-white">Voting is open.</p>
                <p class="text-white/60 text-sm">Vote only if you watched every finalist presentation.</p>
                <a
                    href="/judge/final"
                    class="flex items-center justify-center gap-2 w-full py-3.5 px-6 bg-white text-castle-skyDeep font-bold rounded-xl transition-all active:scale-[0.98] hover:bg-white/90"
                >
                    Vote for the winners <Icon icon="mdi:arrow-right" />
                </a>
            {:else}
                <p class="text-xl font-bold text-white">Round 1 is over.</p>
                <p class="text-white/60 text-sm">Watch all {data.final.finalists.length} finalist presentations. Voting opens here after the last one.</p>
            {/if}
        </div>
    {:else if data.manualMode}
        <div class="flex-1 flex flex-col items-center justify-center text-center" role="status">
            <p class="font-bold text-white text-lg">Waiting for your next table.</p>
            <p class="text-white/60 text-sm mt-1">Staff will choose it.</p>
        </div>
    {:else}
        <div class="flex-1 flex flex-col items-center justify-center text-center">
            <p class="font-bold text-white text-lg">No more tables to judge.</p>
            <p class="text-white/60 text-sm mt-1">Thanks for judging.</p>
        </div>
    {/if}
</div>
