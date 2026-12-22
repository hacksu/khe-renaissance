<script lang="ts">
    import { enhance } from "$app/forms";
    import Button from "$components/Button.svelte";
    import Modal from "$components/Modal.svelte";
    import Icon from "@iconify/svelte";
    import { sendInvite } from "$lib/invite";
    import { invalidateAll } from "$app/navigation";
    import type { ActionData, PageData } from './$types';

    let { data, form }: { data: PageData; form: ActionData } = $props();

    type Judge = PageData['judges'][number];

    let showAddJudgeModal = $state(false);
    let newJudgeEmail = $state("");
    let isAddingJudge = $state(false);
    let resendingId = $state<string | null>(null);

    let showRemoveJudgeModal = $state(false);
    let judgeToRemove = $state<Judge | null>(null);
    let removeJudgeForm = $state<HTMLFormElement | undefined>();

    let editingTrackId = $state<string | null>(null);
    let editingTrackValue = $state<string>("");

    function startEditTrack(judge: Judge) {
        editingTrackId = judge.id;
        editingTrackValue = judge.judgeTrackId ?? "";
    }

    function cancelEditTrack() {
        editingTrackId = null;
        editingTrackValue = "";
    }

    let editingTablesId = $state<string | null>(null);
    let tablesInput = $state("");
    const tableLabel = (id: string) => data.manual.projects.find((p) => p.id === id)?.tableNumber ?? '?';
    const remainingTables = (judgeId: string) =>
        (data.manual.queues[judgeId] ?? [])
            .filter((id) => data.manual.visits[judgeId]?.[id] !== 'completed')
            .map(tableLabel)
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    function startEditTables(judge: Judge) {
        editingTablesId = judge.id;
        tablesInput = remainingTables(judge.id).join(', ');
    }

    async function addJudge() {
        if (!newJudgeEmail) return;
        isAddingJudge = true;
        try {
            await sendInvite(newJudgeEmail, "judge");
            alert("Invitation sent!");
            showAddJudgeModal = false;
            newJudgeEmail = "";
        } catch (e) {
            alert((e as Error).message);
        } finally {
            isAddingJudge = false;
            await invalidateAll();
        }
    }

    async function resendLink(recipient: { id: string; email: string }) {
        resendingId = recipient.id;
        try {
            await sendInvite(recipient.email, "judge");
            alert(`Magic link sent to ${recipient.email}`);
        } catch (e) {
            alert((e as Error).message);
        } finally {
            resendingId = null;
        }
    }

    function handleRemoveConfirm() {
        if (removeJudgeForm) removeJudgeForm.requestSubmit();
        showRemoveJudgeModal = false;
    }

    let now = $state(Date.now());
    $effect(() => {
        const tick = setInterval(() => now = Date.now(), 1000);
        const poll = setInterval(() => invalidateAll(), 10_000);
        return () => { clearInterval(tick); clearInterval(poll); };
    });
    const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

    const atTable = $derived(data.judges.filter((j) => j.tableVisits?.some((v) => v.status === 'active')).length);
    const completedTotal = $derived(data.judges.reduce((sum, j) => sum + j._count.tableVisits, 0));
</script>

<div class="p-6 pt-24 min-h-screen text-offwhite">
    <div class="flex flex-wrap justify-between items-end gap-4 mb-6">
        <div>
            <h1 class="text-3xl font-bold font-serif text-offwhite">Judges</h1>
            <p class="flex flex-wrap gap-x-5 text-offwhite/60 text-sm mt-1 tabular-nums">
                <span>{data.judges.length} judges</span>
                <span>{atTable} at a table</span>
                <span>{completedTotal} tables completed</span>
            </p>
        </div>
        <div>
            <Button onclick={() => showAddJudgeModal = true} class="px-4 whitespace-nowrap font-bold text-castle-skyDeep">
                Invite Judge
            </Button>
        </div>
    </div>

    {#if form?.error}
        <div role="alert" class="bg-red-500/20 border border-red-500/30 rounded-xl p-3 text-red-200 text-sm mb-4">
            {form.error}
        </div>
    {/if}
    {#if form?.notice}
        <div role="status" class="bg-castle-torchAmber/10 border border-castle-torchAmber/40 rounded-xl p-3 text-castle-torchAmber text-sm mb-4">
            {form.notice}
        </div>
    {/if}

    {#if data.capacity?.short}
        <div role="status" class="bg-castle-torchAmber/10 border border-castle-torchAmber/40 rounded-xl p-3 text-castle-torchAmber text-sm mb-4">
            <p class="font-bold">Not every team will be judged in time.</p>
            <p class="mt-1 text-offwhite/80">
                Judging ends in {data.capacity.minutesLeft} min. {data.capacity.workingJudges} {data.capacity.workingJudges === 1 ? 'judge is' : 'judges are'} working, enough for about {data.capacity.visitsLeft} more {data.capacity.visitsLeft === 1 ? 'visit' : 'visits'}, but {data.capacity.unseenTeams} {data.capacity.unseenTeams === 1 ? 'team has' : 'teams have'} not been seen yet. Add judges, extend judging, or shorten time per table.
            </p>
        </div>
    {/if}

    <div class="bg-castle-stoneDark/60 rounded-xl border border-castle-stoneMid/60 overflow-x-auto">
        <table class="w-full text-left text-sm tabular-nums">
            <thead class="border-b border-castle-stoneMid/60 text-offwhite/60 uppercase tracking-widest text-xs">
                <tr>
                    <th class="p-4 font-bold">Judge</th>
                    <th class="p-4 font-bold">Track</th>
                    <th class="p-4 font-bold text-right">Completed</th>
                    <th class="p-4 font-bold">Current Table</th>
                    {#if data.timePerTable}
                        <th class="p-4 font-bold">Time</th>
                    {/if}
                    <th class="p-4 font-bold">Assigning</th>
                    <th class="p-4"><span class="sr-only">Actions</span></th>
                </tr>
            </thead>
            <tbody class="divide-y divide-castle-stoneMid/40">
                {#each data.judges as judge}
                    {@const activeVisit = judge.tableVisits?.[0] ?? null}
                    <tr class="hover:bg-white/5 transition-colors">
                        <td class="p-4">
                            <div class="font-semibold text-offwhite">{judge.name}</div>
                            <div class="text-xs text-offwhite/50">{judge.email}</div>
                        </td>
                        <td class="p-4">
                            {#if editingTrackId === judge.id}
                                <form
                                    method="POST"
                                    action="?/updateTrack"
                                    use:enhance={() => {
                                        return async ({ update }: { update: () => Promise<void> }) => {
                                            editingTrackId = null;
                                            await update();
                                        };
                                    }}
                                    class="flex items-center gap-3"
                                >
                                    <input type="hidden" name="userId" value={judge.id} />
                                    <select
                                        name="judgeTrackId"
                                        bind:value={editingTrackValue}
                                        aria-label="Track for {judge.name}"
                                        class="text-sm rounded-md border border-castle-stoneMid bg-castle-skyDeep text-offwhite px-2 py-1"
                                    >
                                        <option value="">General (all tracks)</option>
                                        {#each data.tracks as track}
                                            <option value={track.id}>{track.name}</option>
                                        {/each}
                                    </select>
                                    <button type="submit" class="text-accent text-xs font-bold hover:underline">Save</button>
                                    <button type="button" onclick={cancelEditTrack} class="text-offwhite/60 text-xs hover:underline">Cancel</button>
                                </form>
                            {:else}
                                <div class="flex items-baseline gap-3">
                                    <span class="text-offwhite/80">{judge.judgeTrack?.name ?? "General"}</span>
                                    <button onclick={() => startEditTrack(judge)} class="text-accent text-xs hover:underline">Change</button>
                                </div>
                            {/if}
                        </td>
                        <td class="p-4 text-right text-offwhite/80">{judge._count.tableVisits}</td>
                        <td class="p-4">
                            {#if activeVisit}
                                <span class="text-offwhite">{activeVisit.project?.name}</span>
                                {#if activeVisit.project?.tableNumber}<span class="ml-1.5 text-offwhite/50">#{activeVisit.project.tableNumber}</span>{/if}
                                {#if activeVisit.status === 'assigned'}<span class="block text-xs text-offwhite/50 mt-1">Assigned, not started</span>{/if}
                            {:else}
                                <Icon icon="mdi:minus" class="text-offwhite/40" aria-label="None" />
                            {/if}
                        </td>
                        {#if data.timePerTable}
                            <td class="p-4 whitespace-nowrap">
                                {#if activeVisit?.startedAt}
                                    {@const elapsed = Math.floor((now - new Date(activeVisit.startedAt).getTime()) / 1000)}
                                    {@const total = data.timePerTable * 60}
                                    <span class="{elapsed >= total ? 'text-red-400 font-bold' : elapsed >= total / 2 ? 'text-castle-torchAmber' : 'text-offwhite/80'}">
                                        {formatTime(elapsed)}
                                    </span>
                                    <span class="text-offwhite/40">/ {formatTime(total)}</span>
                                {:else}
                                    <Icon icon="mdi:minus" class="text-offwhite/40" aria-label="None" />
                                {/if}
                            </td>
                        {/if}
                        <td class="p-4">
                            <form method="POST" action="?/setManualMode" use:enhance>
                                <input type="hidden" name="userId" value={judge.id} />
                                <input type="hidden" name="manualMode" value={judge.manualMode ? "false" : "true"} />
                                <button
                                    class="text-xs font-bold px-2.5 py-1 rounded-md border transition-colors {judge.manualMode ? 'border-castle-torchAmber/60 text-castle-torchAmber' : 'border-castle-stoneMid text-offwhite/70 hover:bg-castle-stoneMid/40'}"
                                    title={judge.manualMode ? 'Automatic table assignment is off for this judge. Click to turn it on.' : 'The next table is picked automatically for this judge. Click to turn it off.'}
                                >
                                    {judge.manualMode ? 'Manual' : 'Automatic'}
                                </button>
                            </form>
                            {#if judge.manualMode}
                                {#if editingTablesId === judge.id}
                                    <form
                                        method="POST"
                                        action="?/setManualTables"
                                        use:enhance={() => async ({ result, update }) => { if (result.type === 'success') editingTablesId = null; await update({ reset: false }); }}
                                        class="mt-2 flex items-center gap-2"
                                    >
                                        <input type="hidden" name="userId" value={judge.id} />
                                        <input
                                            name="tables"
                                            bind:value={tablesInput}
                                            aria-label="Tables for {judge.name}"
                                            placeholder="4, 7, 12-15"
                                            class="w-44 text-sm rounded-md border border-castle-stoneMid bg-castle-skyDeep text-offwhite px-2 py-1"
                                        />
                                        <button type="submit" class="text-accent text-xs font-bold hover:underline">Save</button>
                                        <button type="button" onclick={() => editingTablesId = null} class="text-offwhite/60 text-xs hover:underline">Cancel</button>
                                    </form>
                                {:else}
                                    {@const remaining = remainingTables(judge.id)}
                                    <div class="mt-2 text-xs">
                                        <span class="{remaining.length ? 'text-offwhite/70' : 'text-castle-torchAmber'}">{remaining.length ? `Tables ${remaining.join(', ')}` : 'No tables left'}</span>
                                        <button onclick={() => startEditTables(judge)} class="ml-2 text-accent hover:underline">Edit</button>
                                    </div>
                                {/if}
                            {/if}
                        </td>
                        <td class="p-4">
                            <div class="flex justify-end gap-4 whitespace-nowrap">
                                {#if activeVisit}
                                    <form method="POST" action="?/release" use:enhance onsubmit={(event) => {
                                        if (!confirm(`Release ${judge.name}'s unfinished visit? Only do this if they have left the table. Unsubmitted feedback will not be saved.`)) event.preventDefault();
                                    }}>
                                        <input type="hidden" name="visitId" value={activeVisit.id} />
                                        <button type="submit" class="text-xs text-castle-torchAmber hover:underline">Release</button>
                                    </form>
                                {/if}
                                <button
                                    class="text-xs text-offwhite/70 hover:text-offwhite disabled:opacity-50"
                                    onclick={() => resendLink(judge)}
                                    disabled={resendingId === judge.id}
                                >
                                    {resendingId === judge.id ? "Sending..." : "Resend link"}
                                </button>
                                <button
                                    class="text-xs text-red-300 hover:text-red-200"
                                    onclick={() => { judgeToRemove = judge; showRemoveJudgeModal = true; }}
                                >
                                    Remove
                                </button>
                            </div>
                        </td>
                    </tr>
                {/each}
                {#if data.judges.length === 0}
                    <tr>
                        <td colspan="99" class="p-8 text-center text-offwhite/50">No judges yet.</td>
                    </tr>
                {/if}
            </tbody>
        </table>
    </div>

    {#if data.pendingInvites.length > 0}
        <section aria-labelledby="pending-heading" class="mt-8">
            <h2 id="pending-heading" class="text-lg font-bold font-serif text-offwhite mb-1">Invited, not signed in yet</h2>
            <p class="text-sm text-offwhite/60 mb-3">Sign-in links work for 24 hours. Resend the link if a judge says theirs expired.</p>
            <ul class="bg-castle-stoneDark/60 rounded-xl border border-castle-stoneMid/60 divide-y divide-castle-stoneMid/40 text-sm">
                {#each data.pendingInvites as invite (invite.id)}
                    <li class="flex flex-wrap items-center justify-between gap-3 p-4">
                        <span class="text-offwhite break-all">{invite.email}</span>
                        <span class="flex gap-4">
                            <button class="text-xs text-offwhite/70 hover:text-offwhite disabled:opacity-50" onclick={() => resendLink(invite)} disabled={resendingId === invite.id}>
                                {resendingId === invite.id ? "Sending..." : "Resend link"}
                            </button>
                            <form method="POST" action="?/revokeInvite" use:enhance>
                                <input type="hidden" name="inviteId" value={invite.id} />
                                <button class="text-xs text-red-300 hover:text-red-200">Revoke</button>
                            </form>
                        </span>
                    </li>
                {/each}
            </ul>
        </section>
    {/if}
</div>

<form method="POST" action="?/removeJudge" bind:this={removeJudgeForm} use:enhance class="hidden">
    <input type="hidden" name="userId" value={judgeToRemove?.id ?? ""} />
</form>

<Modal
    open={showRemoveJudgeModal}
    title="Remove Judge"
    message={`Are you sure you want to remove ${judgeToRemove?.name}? Their role will be reverted.`}
    onConfirm={handleRemoveConfirm}
    onCancel={() => showRemoveJudgeModal = false}
/>

<Modal
    open={showAddJudgeModal}
    title="Invite Judge"
    confirmText={isAddingJudge ? "Sending..." : "Send Invitation"}
    onConfirm={addJudge}
    onCancel={() => showAddJudgeModal = false}
>
    <div class="space-y-4">
        <p class="text-sm text-white/70">
            Enter the judge's email address. They will receive a magic link to log in.
        </p>
        <div>
            <label for="new-judge-email" class="text-xs font-bold text-white/70 uppercase tracking-wider block mb-1">Email Address</label>
            <input
                id="new-judge-email"
                bind:value={newJudgeEmail}
                type="email"
                placeholder="judge@example.com"
                class="w-full rounded-md border-white/20 bg-white/10 text-white shadow-sm focus:border-accent focus:ring-accent text-sm placeholder-white/50"
            />
        </div>
    </div>
</Modal>
