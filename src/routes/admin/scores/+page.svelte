<script lang="ts">
    import { enhance } from "$app/forms";
    import { untrack } from "svelte";
    import AutoRefresh from "$components/AutoRefresh.svelte";
    import BulkEmailStatus from "$components/BulkEmailStatus.svelte";
    import RankingEvidence from "$components/RankingEvidence.svelte";
    import { MIN_JUDGES_PER_TEAM, finalistCautions, rankingEvidence } from "judging-core/evidence";
    import { sameScore } from "judging-core/ranking";
    import Icon from "@iconify/svelte";
    import type { ActionData, PageData } from './$types';

    let { data, form }: { data: PageData; form: ActionData } = $props();

    type ScoreRow = PageData['theme'][number];

    let isClearing = $state(false);
    let isSendingFeedback = $state(false);
    let toggledOptional = $state<string[]>([]);
    let sortBy = $state('display');
    let viewMode = $state<'tracks' | 'overall' | 'theme'>('overall');
    let finalistCount = $state(untrack(() => data.defaultFinalists));
    let tieOrders = $state<Record<string, string[]>>({});
    let tieReasons = $state<Record<string, string>>({});
    let roundOneReady = $derived(data.final.roundOneClosed && data.final.activeVisits.length === 0 && data.final.pendingComparisons.length === 0 && data.rankingSettled);

    type TieGroup = PageData['final']['tieGroups'][number];

    function tieGroupKey(group: TieGroup): string {
        return group.teams.map((team) => team.projectId).sort().join(',');
    }

    function setTieOrder(group: TieGroup, position: number, projectId: string) {
        const key = tieGroupKey(group);
        const order = [...(tieOrders[key] ?? group.teams.map((team) => team.projectId))];
        const previousPosition = order.indexOf(projectId);
        if (previousPosition < 0) return;
        [order[position], order[previousPosition]] = [order[previousPosition], order[position]];
        tieOrders[key] = order;
    }

    let allResults = $derived(
        getSortedResults(Object.values(data.results).flat())
    );

    let allRows = $derived(Object.values(data.results).flat());
    let splitRanking = $derived(rankingEvidence(allRows).groups.length > 0);

    const lockMessage = () => {
        const cautions = finalistCautions(allRows, finalistCount);
        const ranked = allRows.filter((row) => row.coreScore !== null).length;
        const lock = finalistCount >= ranked ? `Lock all ${ranked} ranked teams as finalists` : `Lock the top ${finalistCount} teams as finalists`;
        return cautions.length === 0
            ? `${lock} using the completed round 1 scores?`
            : `This ranking has weak evidence.\n\n${cautions.join('\n\n')}\n\n${lock} anyway?`;
    };

    const rankIn = (results: ScoreRow[], index: number) => {
        const key = (row: ScoreRow) => (sortBy === 'display' || viewMode === 'tracks' ? getDisplayScore(row) : row.optionalScores[sortBy]) ?? -Infinity;
        const own = key(results[index]);
        const first = results.findIndex((row) => key(row) === own || sameScore(key(row), own));
        return first + 1;
    };

    const PLACES = ['1st', '2nd', '3rd'];
    let podiumPlace = $derived(new Map(data.podium.onPodium.map((p) => [p.projectId, p])));
    let podiumUndecided = $derived(new Set(data.podium.undecided));

    function getDisplayScore(result: { coreScore: number | null; optionalScores: Record<string, number | null> }): number | null {
        if (result.coreScore === null) return null;
        if (viewMode === 'tracks') return result.coreScore;
        let score = result.coreScore;
        for (const id of toggledOptional) {
            score += result.optionalScores[id] ?? 0;
        }
        return score;
    }

    function getSortedResults(results: ScoreRow[]): ScoreRow[] {
        return [...results].sort((a, b) => {
            if (viewMode === 'tracks' || sortBy === 'display') return (getDisplayScore(b) ?? -Infinity) - (getDisplayScore(a) ?? -Infinity) || 0;
            const aScore = a.optionalScores[sortBy] ?? -Infinity;
            const bScore = b.optionalScores[sortBy] ?? -Infinity;
            return bScore - aScore || 0;
        });
    }

    function toggleOptional(criterionId: string) {
        if (toggledOptional.includes(criterionId)) {
            toggledOptional = toggledOptional.filter(id => id !== criterionId);
        } else {
            toggledOptional = [...toggledOptional, criterionId];
        }
        if (sortBy !== 'display') sortBy = 'display';
    }

    const confirmClear = () =>
        confirm("Delete all visits, ratings, comparisons and final votes, including visits in progress? Judges at tables will lose unsubmitted feedback. This cannot be undone.");

    const confirmEnhance = (message: string | (() => string)) => ({ cancel }: { cancel: () => void }) => {
        if (!confirm(typeof message === 'string' ? message : message())) cancel();
    };
    const finalButton = "flex items-center gap-2 px-4 py-2 border border-castle-stoneMid text-offwhite rounded-lg hover:bg-castle-stoneMid/40 transition-colors font-bold text-sm";

</script>

<AutoRefresh every={5_000} />

<div class="p-6 pt-24 min-h-screen text-offwhite">
    <div class="flex flex-wrap justify-between items-end gap-4 mb-6">
        <h1 class="text-3xl font-bold font-serif text-offwhite">Results</h1>

        <div class="flex flex-wrap gap-2">
            <div class="flex items-center rounded-lg overflow-hidden border border-castle-stoneMid text-sm font-bold" role="group" aria-label="View">
                {#each [['tracks', 'Track Prizes'], ['overall', 'Overall'], ['theme', 'Theme']] as [mode, label]}
                    <button
                        aria-pressed={viewMode === mode}
                        onclick={() => viewMode = mode as typeof viewMode}
                        class="px-3 py-2 transition-colors {viewMode === mode ? 'bg-castle-torchOrange text-castle-skyDeep' : 'text-offwhite/70 hover:bg-castle-stoneMid/40'}"
                    >
                        {label}
                    </button>
                {/each}
            </div>

            <form method="POST" action="?/sendFeedback" use:enhance={({ cancel }) => {
                if (!confirm(`${data.feedbackRun ? 'Feedback emails were already sent. Send them again' : 'Send feedback emails'} to all project teams? This cannot be undone.`)) { cancel(); return; }
                isSendingFeedback = true;
                return async ({ update }: { update: () => void }) => {
                    isSendingFeedback = false;
                    await update();
                };
            }}>
                <button
                    disabled={isSendingFeedback || data.feedbackRun?.running}
                    class="flex items-center gap-2 px-4 py-2 border border-castle-stoneMid text-offwhite rounded-lg hover:bg-castle-stoneMid/40 transition-colors font-bold text-sm disabled:opacity-50"
                >
                    <Icon icon="mdi:email-send-outline" />
                    {isSendingFeedback || data.feedbackRun?.running ? "Sending..." : "Send Feedback Emails"}
                </button>
            </form>

            <form method="POST" action="?/clearAll" use:enhance={({ cancel }) => {
                if (!confirmClear()) {
                    cancel();
                    return;
                }
                isClearing = true;
                return async ({ update }: { update: () => void }) => {
                    isClearing = false;
                    await update();
                };
            }}>
                <button
                    disabled={isClearing}
                    class="flex items-center gap-2 px-4 py-2 border border-red-400/50 text-red-300 rounded-lg hover:bg-red-500/10 transition-colors font-bold text-sm disabled:opacity-50"
                >
                    <Icon icon="mdi:trash-can-outline" />
                    {isClearing ? "Clearing..." : "Clear All Scores"}
                </button>
            </form>
        </div>
    </div>

    {#if form?.message}
        <div role="alert" class="bg-red-500/20 border border-red-500/30 rounded-xl p-3 text-red-200 text-sm mb-4">
            {form.message}
        </div>
    {/if}

    <BulkEmailStatus run={data.feedbackRun} label="Feedback emails" />

    {#if !data.rankingSettled}
        <div role="alert" class="bg-castle-torchAmber/10 border border-castle-torchAmber/40 rounded-xl p-3 text-castle-torchAmber text-sm mb-4">
            The quality ranking did not fully settle. Treat close scores as ties and check again after the next comparison.
        </div>
    {/if}

    <section aria-labelledby="final-heading" class="mb-10 bg-castle-stoneDark/60 rounded-xl border border-castle-stoneMid/60 p-5 space-y-4">
        <div class="flex flex-wrap justify-between items-start gap-4">
            <div class="max-w-2xl">
                <h2 id="final-heading" class="text-xl font-bold font-serif text-offwhite">Final</h2>
                <p class="text-sm text-offwhite/70 mt-1">
                    {#if !data.final.started && !data.final.roundOneClosed}
                        Close round 1 before locking finalists.
                    {:else if !data.final.started}
                        {roundOneReady ? 'Round 1 is closed. Ready to lock finalists.' : 'Round 1 is closed. Waiting for visits, comparisons and ranking to finish.'}
                    {:else if data.final.votingOpen}
                        Voting is open. {data.final.ballots} of {data.final.ballots + data.final.notVoted.length} judges have voted.
                    {:else if data.final.ballots > 0}
                        Voting is closed with {data.final.ballots} {data.final.ballots === 1 ? 'ballot' : 'ballots'}.
                    {:else}
                        Finalists present to every judge. Open voting after the last presentation.
                    {/if}
                </p>
            </div>
            <div class="flex flex-wrap gap-2">
                {#if !data.final.started && !data.final.roundOneClosed}
                    <form method="POST" action="?/closeRoundOne" use:enhance={confirmEnhance('Close round 1? Unstarted assignments are cancelled. Judges must finish active visits and comparisons before finalists are locked.')}>
                        <button class={finalButton}>Close round 1</button>
                    </form>
                {:else if !data.final.started}
                    <form method="POST" action="?/startFinal" class="flex items-center gap-2" use:enhance={confirmEnhance(lockMessage)}>
                        <label for="final-size" class="text-sm text-offwhite/70">Top</label>
                        <input id="final-size" name="size" type="number" min="2" bind:value={finalistCount} class="w-16 rounded-md border border-castle-stoneMid bg-castle-skyDeep text-offwhite px-2 py-1.5 text-sm" />
                        <button disabled={!roundOneReady} class="{finalButton} disabled:opacity-50 disabled:cursor-not-allowed">Lock finalists</button>
                    </form>
                {:else}
                    {#if data.final.votingOpen}
                        <form method="POST" action="?/closeVoting" use:enhance><button class={finalButton}>Close voting</button></form>
                    {:else}
                        <form method="POST" action="?/openVoting" use:enhance={data.final.ballots > 0 ? confirmEnhance('Reopen voting? This clears all recorded tie-breaks.') : undefined}><button class={finalButton}>{data.final.ballots > 0 ? 'Reopen voting' : 'Open voting'}</button></form>
                    {/if}
                {/if}
                {#if data.final.started || data.final.roundOneClosed}
                    <form method="POST" action="?/cancelFinal" use:enhance={confirmEnhance('Resume round 1? This deletes the final, final votes and recorded tie-breaks.')}>
                        <button class="flex items-center gap-2 px-4 py-2 border border-red-400/50 text-red-300 rounded-lg hover:bg-red-500/10 transition-colors font-bold text-sm">{data.final.started ? 'Cancel final' : 'Resume round 1'}</button>
                    </form>
                {/if}
            </div>
        </div>

        {#if data.final.roundOneClosed && !data.final.started}
            {#if data.final.activeVisits.length > 0}
                <div class="space-y-2">
                    <h3 class="text-sm font-bold">Active visits ({data.final.activeVisits.length})</h3>
                    <ul class="text-sm text-offwhite/70 space-y-1">
                        {#each data.final.activeVisits as visit (visit.id)}
                            <li>{visit.judgeName} — {visit.projectName}</li>
                        {/each}
                    </ul>
                    <a href="/admin/judges" class="text-sm text-accent hover:underline">Manage judges to release abandoned visits</a>
                </div>
            {/if}
            {#if data.final.pendingComparisons.length > 0}
                <div class="space-y-2">
                    <h3 class="text-sm font-bold">Pending comparisons ({data.final.pendingComparisons.length})</h3>
                    <ul class="text-sm text-offwhite/70 space-y-1">
                        {#each data.final.pendingComparisons as comparison (comparison.id)}
                            <li class="flex flex-wrap items-baseline gap-x-4">
                                <span>{comparison.judgeName} — {comparison.projectAName} / {comparison.projectBName}</span>
                                <form method="POST" action="?/discardComparison" use:enhance={confirmEnhance(`Discard ${comparison.judgeName}'s unfinished comparison? Only do this if they have left.`)}>
                                    <input type="hidden" name="comparisonId" value={comparison.id} />
                                    <button class="text-xs text-castle-torchAmber hover:underline">Discard</button>
                                </form>
                            </li>
                        {/each}
                    </ul>
                </div>
            {/if}
        {/if}

        {#if data.final.started}
            <div class="overflow-x-auto">
                <table class="w-full text-left text-sm tabular-nums">
                    <thead class="border-b border-castle-stoneMid/60 text-offwhite/60 uppercase tracking-widest text-xs">
                        <tr>
                            <th class="p-3 font-bold w-16 text-center">Place</th>
                            <th class="p-3 font-bold">Team</th>
                            <th class="p-3 font-bold text-right">Round 1 rank</th>
                            <th class="p-3 font-bold text-right">Points</th>
                            {#each ['1st', '2nd', '3rd'].slice(0, data.final.places) as label}
                                <th class="p-3 font-bold text-right">{label} picks</th>
                            {/each}
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-castle-stoneMid/40">
                        {#each data.final.standings as row}
                            <tr>
                                <td class="p-3 text-center text-offwhite/80">{data.final.ballots > 0 ? row.rank : ''}</td>
                                <td class="p-3 font-semibold text-offwhite">
                                    {row.name}{#if row.tableNumber}<span class="ml-1.5 font-normal text-offwhite/50">#{row.tableNumber}</span>{/if}
                                    <span class="block text-xs font-normal text-offwhite/50">{row.track}</span>
                                    {#if row.tied && row.rank <= data.final.places && data.final.ballots > 0 && !data.final.votingOpen}<span class="block text-xs font-normal text-castle-torchAmber mt-1">Podium tie: record the judges' show of hands below</span>{/if}
                                    {#if row.tieBreakReason}<span class="block text-xs font-normal text-offwhite/70 mt-1">Tie-break: {row.tieBreakReason}</span>{/if}
                                </td>
                                <td class="p-3 text-right text-offwhite/70">{row.seed}</td>
                                <td class="p-3 text-right font-bold text-lg text-accent">{row.points}</td>
                                {#each row.places as count}
                                    <td class="p-3 text-right text-offwhite/80">{count}</td>
                                {/each}
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
            {#if (data.final.votingOpen || data.final.ballots > 0) && data.final.notVoted.length > 0}
                <p class="text-sm text-offwhite/70">Not voted: {data.final.notVoted.join(', ')}</p>
            {/if}
            {#if !data.final.votingOpen && data.final.ballots > 0}
                {#each data.final.tieGroups as group (tieGroupKey(group))}
                    {@const key = tieGroupKey(group)}
                    <form method="POST" action="?/resolveTie" use:enhance class="border-t border-castle-stoneMid/60 pt-4 space-y-3">
                        <h3 class="font-bold">Resolve tie for {PLACES[group.rank - 1] ?? `place ${group.rank}`}</h3>
                        <p class="text-sm text-offwhite/70">Record the judges' show-of-hands order.</p>
                        <div class="flex flex-wrap gap-3">
                            {#each group.teams as team, index (team.projectId)}
                                <label class="text-sm text-offwhite/70 space-y-1">
                                    <span class="block">Place {group.rank + index}</span>
                                    <select name="projectId" value={tieOrders[key]?.[index] ?? team.projectId} onchange={(event) => setTieOrder(group, index, event.currentTarget.value)} class="max-w-full rounded-md border border-castle-stoneMid bg-castle-skyDeep text-offwhite px-2 py-1.5 text-sm">
                                        {#each group.teams as option (option.projectId)}
                                            <option value={option.projectId}>{option.name}</option>
                                        {/each}
                                    </select>
                                </label>
                            {/each}
                        </div>
                        <label class="block text-sm text-offwhite/70 space-y-1">
                            <span class="block">Reason</span>
                            <textarea name="reason" required rows="2" bind:value={tieReasons[key]} class="block w-full rounded-md border border-castle-stoneMid bg-castle-skyDeep text-offwhite px-2 py-1.5 text-sm"></textarea>
                        </label>
                        <button class={finalButton}>Record tie-break</button>
                    </form>
                {/each}
            {/if}
        {/if}
    </section>

    {#if viewMode !== 'theme'}
        <RankingEvidence rows={allRows} stage={data.final.started ? "final" : data.final.roundOneClosed ? "closed" : "judging"} />
    {/if}

    {#if viewMode === 'tracks'}
        {#if data.podium.provisional}
            <div role="status" class="bg-castle-torchAmber/10 border border-castle-torchAmber/40 rounded-xl p-3 text-castle-torchAmber text-sm mb-6">
                Track winners are provisional until final voting closes{data.final.ballots === 0 ? '; no final votes yet, so no team is excluded' : ''}.
            </div>
        {:else if data.podium.undecided.length > 0}
            <div role="status" class="bg-castle-torchAmber/10 border border-castle-torchAmber/40 rounded-xl p-3 text-castle-torchAmber text-sm mb-6">
                A tie at the overall podium cutoff is still open. Track winners in those teams' tracks depend on the show of hands.
            </div>
        {/if}
    {/if}

    {#if data.optionalCriteria.length > 0 && viewMode === 'overall'}
        <div class="flex flex-wrap items-center gap-2 mb-8">
            <span class="text-xs font-bold text-offwhite/60 uppercase tracking-widest">Include in score:</span>
            {#each data.optionalCriteria as criterion}
                {@const isToggled = toggledOptional.includes(criterion.id)}
                {@const isSorting = sortBy === criterion.id}
                <div class="flex items-center rounded-lg overflow-hidden border border-castle-stoneMid text-sm font-bold">
                    <button
                        aria-pressed={isToggled}
                        onclick={() => toggleOptional(criterion.id)}
                        class="px-3 py-1.5 transition-colors {isToggled ? 'bg-accent text-castle-skyDeep' : 'text-offwhite/70 hover:bg-castle-stoneMid/40'}"
                    >
                        {#if isToggled}<Icon icon="mdi:check" class="inline-block mr-1" />{:else}+{/if} {criterion.name}
                    </button>
                    <button
                        aria-pressed={isSorting}
                        onclick={() => sortBy = isSorting ? 'display' : criterion.id}
                        class="px-2 py-1.5 border-l border-castle-stoneMid transition-colors {isSorting ? 'bg-accent/20 text-accent' : 'text-offwhite/60 hover:bg-castle-stoneMid/40'}"
                        title="Sort by {criterion.name}"
                        aria-label="Sort by {criterion.name}"
                    >
                        <Icon icon={isSorting ? "mdi:sort-descending" : "mdi:sort"} class="w-3.5 h-3.5" />
                    </button>
                </div>
            {/each}
            {#if sortBy !== 'display'}
                <button
                    onclick={() => sortBy = 'display'}
                    class="text-xs px-2 py-1 text-offwhite/60 hover:text-offwhite transition-colors"
                >
                    Reset sort
                </button>
            {/if}
        </div>
    {/if}

    <div class="space-y-10">

        {#snippet resultsTable(results: ScoreRow[], showTrack: boolean, showTrackFit: boolean, ranked = true)}
            <div class="bg-castle-stoneDark/60 rounded-xl border border-castle-stoneMid/60 overflow-x-auto">
                <table class="w-full text-left text-sm tabular-nums">
                    <thead class="border-b border-castle-stoneMid/60 text-offwhite/60 uppercase tracking-widest text-xs">
                        <tr>
                            <th class="p-4 font-bold w-16 text-center">Rank</th>
                            <th class="p-4 font-bold">Team</th>
                            {#if showTrack}<th class="p-4 font-bold">Track</th>{/if}
                            <th class="p-4 font-bold text-right w-28">Comparisons</th>
                            {#if showTrackFit}<th class="p-4 font-bold text-right w-40">Track Eligibility</th>{/if}
                            {#each data.optionalCriteria as criterion}
                                {#if viewMode !== 'tracks' && (toggledOptional.includes(criterion.id) || sortBy === criterion.id)}
                                    <th class="p-4 font-bold text-right w-36">{criterion.name}</th>
                                {/if}
                            {/each}
                            <th class="p-4 font-bold text-right w-32">
                                {viewMode === 'tracks' || toggledOptional.length === 0 ? 'Quality Score' : 'Score'}
                            </th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-castle-stoneMid/40">
                        {#each results as result, i}
                            {@const score = getDisplayScore(result)}
                            <tr class="hover:bg-white/5 transition-colors">
                                <td class="p-4 text-offwhite/60 text-center">{#if !ranked || result.coreScore === null}<Icon icon="mdi:minus" class="inline text-offwhite/40" aria-label="Unranked" />{:else}{rankIn(results, i)}{/if}</td>
                                <td class="p-4 font-semibold text-offwhite">
                                    {result.name}{#if result.tableNumber}<span class="ml-1.5 font-normal text-offwhite/50">#{result.tableNumber}</span>{/if}
                                    {#if result.missingReportCount > 0}<span class="block text-xs font-normal text-castle-torchAmber mt-1">Reported not here by {result.missingReportCount} {result.missingReportCount === 1 ? 'judge' : 'judges'}</span>{/if}
                                </td>
                                {#if showTrack}
                                    <td class="p-4 text-offwhite/70">{result.track}</td>
                                {/if}
                                <td class="p-4 text-right text-offwhite/80">
                                    {result.judgementCount}
                                    {#if result.judgeCount > 0}<span class="block text-xs mt-1 {result.judgeCount < MIN_JUDGES_PER_TEAM ? 'text-castle-torchAmber' : 'text-offwhite/60'}">{result.judgeCount} {result.judgeCount === 1 ? 'judge' : 'judges'}</span>{/if}
                                    {#if splitRanking && result.comparisonGroup !== null}<span class="block text-xs mt-1 text-castle-torchAmber">Group {result.comparisonGroup}</span>{/if}
                                </td>
                                {#if showTrackFit}
                                    <td class="p-4 text-right text-offwhite/80">
                                        {#if result.trackFitScore != null}<span>{result.trackFitScore.toFixed(2)} / 5</span>{/if}
                                        <span class="block text-xs mt-1 text-offwhite/60">{result.trackFitCount} {result.trackFitCount === 1 ? 'rating' : 'ratings'}</span>
                                        {#if podiumPlace.has(result.id)}
                                            {@const podium = podiumPlace.get(result.id)!}
                                            <span class="block text-xs mt-1 text-accent">Overall {PLACES[podium.place - 1]}{podium.tied ? ' (tied)' : ''}: no track prize</span>
                                        {:else}
                                            <span class="block text-xs mt-1 {result.trackEligibility === 'eligible' ? 'text-accent' : 'text-castle-torchAmber'}">
                                                {result.trackEligibility === 'eligible' ? 'Eligible' : result.trackEligibility === 'pending' ? `Needs ${data.trackFitMinRatings} Track Fit ratings` : `Below ${data.trackFitThreshold}/5`}
                                            </span>
                                        {/if}
                                        {#if podiumUndecided.has(result.id)}<span class="block text-xs mt-1 text-castle-torchAmber">Tied at the overall podium cutoff: depends on the show of hands</span>{/if}
                                    </td>
                                {/if}
                                {#each data.optionalCriteria as criterion}
                                    {#if viewMode !== 'tracks' && (toggledOptional.includes(criterion.id) || sortBy === criterion.id)}
                                        <td class="p-4 text-right text-accent/80">
                                            {#if result.optionalRatings[criterion.id] != null}{result.optionalRatings[criterion.id]!.toFixed(2)}{:else}<Icon icon="mdi:minus" class="inline text-offwhite/40" aria-label="Not rated" />{/if}
                                        </td>
                                    {/if}
                                {/each}
                                <td class="p-4 text-right">
                                    {#if score === null}
                                        <span class="text-offwhite/50">Unranked</span>
                                    {:else}
                                        <span class="font-bold text-lg text-accent">{score.toFixed(3)}</span>
                                    {/if}
                                </td>
                            </tr>
                        {/each}
                        {#if results.length === 0}
                            <tr>
                                <td colspan="99" class="p-8 text-center text-offwhite/50">No scores recorded yet.</td>
                            </tr>
                        {/if}
                    </tbody>
                </table>
            </div>
        {/snippet}

        {#snippet themeTable(results: ScoreRow[])}
            <div class="bg-castle-stoneDark/60 rounded-xl border border-castle-stoneMid/60 overflow-x-auto">
                <table class="w-full text-left text-sm tabular-nums">
                    <thead class="border-b border-castle-stoneMid/60 text-offwhite/60 uppercase tracking-widest text-xs">
                        <tr>
                            <th class="p-4 font-bold w-16 text-center">Rank</th>
                            <th class="p-4 font-bold">Team</th>
                            <th class="p-4 font-bold">Track</th>
                            <th class="p-4 font-bold text-right w-32">Attempted</th>
                            <th class="p-4 font-bold text-right w-32">Theme Score</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-castle-stoneMid/40">
                        {#each results as result, i}
                            <tr class="hover:bg-white/5 transition-colors">
                                <td class="p-4 text-offwhite/60 text-center">{i + 1}</td>
                                <td class="p-4 font-semibold text-offwhite">
                                    {result.name}{#if result.tableNumber}<span class="ml-1.5 font-normal text-offwhite/50">#{result.tableNumber}</span>{/if}
                                    {#if result.missingReportCount > 0}<span class="block text-xs font-normal text-castle-torchAmber mt-1">Reported not here by {result.missingReportCount} {result.missingReportCount === 1 ? 'judge' : 'judges'}</span>{/if}
                                </td>
                                <td class="p-4 text-offwhite/70">{result.track}</td>
                                <td class="p-4 text-right text-offwhite/80">
                                    {result.themeAttemptedCount} of {result.themeTotalVisits}
                                </td>
                                <td class="p-4 text-right font-bold text-lg text-accent">
                                    {#if result.themeScore != null}{result.themeScore.toFixed(2)}{:else}<Icon icon="mdi:minus" class="inline text-offwhite/40" aria-label="None" />{/if}
                                </td>
                            </tr>
                        {/each}
                        {#if results.length === 0}
                            <tr>
                                <td colspan="99" class="p-8 text-center text-offwhite/50">No theme votes recorded yet.</td>
                            </tr>
                        {/if}
                    </tbody>
                </table>
            </div>
        {/snippet}

        {#if viewMode === 'overall'}
            {@render resultsTable(allResults, true, false)}
        {:else if viewMode === 'theme'}
            {@render themeTable(data.theme)}
        {:else}
            {#each Object.entries(data.results).filter(([, results]) => results.some((result) => result.trackId !== null)) as [track, results]}
                {@const eligible = results.filter((result) => result.trackEligibility === 'eligible' && !podiumPlace.has(result.id))}
                {@const excluded = results.filter((result) => result.trackEligibility !== 'eligible' || podiumPlace.has(result.id))}
                {@const bestEligible = Math.max(-Infinity, ...eligible.map((result) => result.coreScore ?? -Infinity))}
                {@const awaitingRatings = excluded.filter((result) => result.trackEligibility === 'pending' && !podiumPlace.has(result.id) && result.coreScore !== null && result.coreScore > bestEligible)}
                <section class="space-y-3">
                    <h2 class="text-xl font-bold font-serif text-offwhite">{track}</h2>
                    {#if results.some((result) => result.trackFitCutoffWaived)}
                        <p class="text-sm text-offwhite/70">No ranked non-podium team meets {data.trackFitThreshold}/5. Cutoff waived; {data.trackFitMinRatings} Track Fit ratings still required.</p>
                    {/if}
                    {#if awaitingRatings.length > 0}
                        <p class="text-sm text-castle-torchAmber">{awaitingRatings.map((result) => result.name).join(', ')} {awaitingRatings.length === 1 ? 'ranks' : 'rank'} higher on quality but {awaitingRatings.length === 1 ? 'needs' : 'need'} {data.trackFitMinRatings} Track Fit ratings to win this prize.</p>
                    {/if}
                    {#if eligible.length > 0}
                        {@render resultsTable(getSortedResults(eligible), false, true)}
                    {:else}
                        <p class="text-sm text-offwhite/60">No eligible teams yet.</p>
                    {/if}
                    {#if excluded.length > 0}
                        <details>
                            <summary class="text-sm text-castle-torchAmber cursor-pointer">Not in the prize ranking: {excluded.length} on the overall podium, awaiting eligibility or below the cutoff</summary>
                            <div class="mt-3">{@render resultsTable(getSortedResults(excluded), false, true, false)}</div>
                        </details>
                    {/if}
                </section>
            {/each}
            {#if !Object.values(data.results).some((results) => results.some((result) => result.trackId !== null))}
                <div class="text-center py-20 text-offwhite/50">No teams assigned to tracks.</div>
            {/if}
        {/if}
    </div>
</div>
