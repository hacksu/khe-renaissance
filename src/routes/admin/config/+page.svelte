<script lang="ts">
    import { enhance } from "$app/forms";
    import Button from "$components/Button.svelte";
    import Card from "$components/Card.svelte";
    import Input from "$components/form/Input.svelte";
    import Icon from "@iconify/svelte";

    let { data, form } = $props();

    let editingTrackId = $state<string | null>(null);
    let editingCriterionId = $state<string | null>(null);

    const confirmDelete = (message: string) => ({ cancel }: { cancel: () => void }) => {
        if (!confirm(message)) cancel();
    };

    const pad = (n: number) => String(n).padStart(2, '0');
    let endsLocal = $state('');
    $effect(() => {
        const ends = data.judgingEndsAt ? new Date(data.judgingEndsAt) : null;
        endsLocal = ends
            ? `${ends.getFullYear()}-${pad(ends.getMonth() + 1)}-${pad(ends.getDate())}T${pad(ends.getHours())}:${pad(ends.getMinutes())}`
            : '';
    });
    const endsIso = $derived.by(() => {
        const ends = endsLocal ? new Date(endsLocal) : null;
        return ends && !isNaN(ends.getTime()) ? ends.toISOString() : '';
    });
</script>

<div class="p-6 pt-24 min-h-screen space-y-10 text-offwhite">
    <h1 class="text-3xl font-bold font-serif text-offwhite">Event Config</h1>

    {#if form?.error}
        <p role="alert" class="bg-red-500/20 border border-red-500/30 rounded-xl p-3 text-red-200 text-sm">{form.error}</p>
    {/if}

    <section>
        <h2 class="text-xl font-bold font-serif text-offwhite mb-3">Tracks</h2>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <div class="bg-castle-stoneDark/60 rounded-xl border border-castle-stoneMid/60 divide-y divide-castle-stoneMid/40">
                {#each data.tracks as track}
                    {#if editingTrackId === track.id}
                        <form method="POST" action="?/updateTrack" use:enhance={() => async ({ result, update }) => { if (result.type === "success") editingTrackId = null; await update({ reset: false }); }} class="p-4 space-y-2">
                            <input type="hidden" name="id" value={track.id} />
                            <input name="name" value={track.name} aria-label="Track name" class="w-full text-sm rounded-md border border-gray-300 px-3 py-1.5 text-black bg-white" required />
                            <input name="description" value={track.description ?? ''} aria-label="Track description" placeholder="Description" class="w-full text-sm rounded-md border border-gray-300 px-3 py-1.5 text-black bg-white" />
                            <div class="flex gap-4 justify-end">
                                <button type="button" onclick={() => editingTrackId = null} class="text-xs text-offwhite/60 hover:underline">Cancel</button>
                                <button type="submit" class="text-xs text-accent font-bold hover:underline">Save</button>
                            </div>
                        </form>
                    {:else}
                        <div class="flex justify-between items-center gap-4 p-4">
                            <div>
                                <p class="font-semibold text-offwhite">{track.name}</p>
                                {#if track.description}<p class="text-sm text-offwhite/60">{track.description}</p>{/if}
                            </div>
                            <div class="flex gap-4 items-center">
                                <button onclick={() => editingTrackId = track.id} class="text-accent text-xs hover:underline">Edit</button>
                                <form method="POST" action="?/deleteTrack" use:enhance={confirmDelete(`Delete the ${track.name} track? Its teams move to General and lose their track prize.`)}>
                                    <input type="hidden" name="id" value={track.id} />
                                    <button class="text-red-300 text-xs hover:text-red-200">Delete</button>
                                </form>
                            </div>
                        </div>
                    {/if}
                {/each}
                {#if data.tracks.length === 0}
                    <p class="p-4 text-offwhite/50">No tracks yet.</p>
                {/if}
            </div>

            <Card>
                <form method="POST" action="?/createTrack" use:enhance class="p-4 space-y-4">
                    <h3 class="font-bold text-lg">Add Track</h3>
                    <Input name="name" label="Name" placeholder="e.g. Healthcare" required />
                    <Input name="description" label="Description" placeholder="Optional" />
                    <Button class="w-full font-bold text-castle-skyDeep">Create Track</Button>
                </form>
            </Card>
        </div>
    </section>

    <section>
        <h2 class="text-xl font-bold font-serif text-offwhite mb-3">Judging Settings</h2>
        <div class="max-w-md">
            <Card>
                <form method="POST" action="?/updateJudgingSettings" use:enhance={() => async ({ update }) => update({ reset: false })} class="p-4 space-y-5">
                    <div class="space-y-1">
                        <label for="timePerTable" class="text-sm font-bold block">Time per table (minutes)</label>
                        <input
                            id="timePerTable"
                            type="number"
                            name="timePerTable"
                            min="1"
                            value={data.timePerTable ?? ''}
                            placeholder="No timer"
                            class="w-full rounded-md border border-gray-300 px-3 py-2 text-black bg-white"
                        />
                        <p class="text-xs text-offwhite/60">Shows a timer to judges. A table left unfinished for twice this long (20 minutes if blank) goes back into rotation.</p>
                    </div>
                    <div class="space-y-1">
                        <label for="judgingEndsAt" class="text-sm font-bold block">Judging ends at</label>
                        <input
                            id="judgingEndsAt"
                            type="datetime-local"
                            bind:value={endsLocal}
                            class="w-full rounded-md border border-gray-300 px-3 py-2 text-black bg-white"
                        />
                        <input type="hidden" name="judgingEndsAt" value={endsIso} />
                        <p class="text-xs text-offwhite/60">The Judges page warns when the judges working cannot reach every unseen team before this time.</p>
                    </div>
                    <div class="space-y-1">
                        <label for="trackMaxWait" class="text-sm font-bold block">Track judges wait at most (minutes)</label>
                        <input
                            id="trackMaxWait"
                            type="number"
                            name="trackMaxWait"
                            min="1"
                            value={data.trackMaxWait ?? ''}
                            placeholder="Always wait"
                            class="w-full rounded-md border border-gray-300 px-3 py-2 text-black bg-white"
                        />
                        <p class="text-xs text-offwhite/60">After waiting this long for a busy table in their track, a track judge gets a free table from another track. Blank keeps them waiting.</p>
                    </div>
                    <div class="space-y-1">
                        <label for="discordInvite" class="text-sm font-bold block">Discord invite link</label>
                        <input
                            id="discordInvite"
                            type="url"
                            name="discordInvite"
                            value={data.discordInvite ?? ''}
                            placeholder="https://discord.gg/..."
                            class="w-full rounded-md border border-gray-300 px-3 py-2 text-black bg-white"
                        />
                        <p class="text-xs text-offwhite/60">Included in approval emails when set.</p>
                    </div>
                    <Button type="submit" class="w-full font-bold text-castle-skyDeep">Save Settings</Button>
                    {#if form && 'saved' in form}<p role="status" class="text-sm text-green-400 text-center">Settings saved.</p>{/if}
                </form>
            </Card>
        </div>
    </section>

    <section>
        <h2 class="text-xl font-bold font-serif text-offwhite mb-3">Judging Criteria</h2>
        <p class="text-sm text-offwhite/60 mb-4">Overall and track prizes use Tech + Creativity + Learned + Vibe. Track Fit is a separate eligibility check: an average of {data.trackFitThreshold}/5 or higher qualifies a team for its track prize.</p>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <div class="bg-castle-stoneDark/60 rounded-xl border border-castle-stoneMid/60 divide-y divide-castle-stoneMid/40">
                {#each data.criteria as criterion}
                    {#if editingCriterionId === criterion.id}
                        <form method="POST" action="?/updateCriterion" use:enhance={() => async ({ result, update }) => { if (result.type === "success") editingCriterionId = null; await update({ reset: false }); }} class="p-4 space-y-3">
                            <input type="hidden" name="id" value={criterion.id} />
                            <input name="name" value={criterion.name} aria-label="Criterion name" class="w-full text-sm rounded-md border border-gray-300 px-3 py-1.5 text-black bg-white" required />
                            <div class="flex items-center gap-3">
                                <label for="criterion-order-{criterion.id}" class="text-xs text-offwhite/60">Order</label>
                                <input id="criterion-order-{criterion.id}" name="order" type="number" value={criterion.order} class="w-24 text-sm rounded-md border border-gray-300 px-3 py-1.5 text-black bg-white" />
                            </div>
                            <p class="text-sm text-offwhite/60">{criterion.isCore ? 'Quality criterion: included equally in Overall and eligible track rankings.' : 'Optional category: rated 1-5, separate from track-prize rankings.'}</p>
                            <div class="flex gap-4 justify-end">
                                <button type="button" onclick={() => editingCriterionId = null} class="text-xs text-offwhite/60 hover:underline">Cancel</button>
                                <button type="submit" class="text-xs text-accent font-bold hover:underline">Save</button>
                            </div>
                        </form>
                    {:else}
                        <div class="flex justify-between items-center gap-4 p-4">
                            <div>
                                <p class="font-semibold text-offwhite">{criterion.name}</p>
                                <p class="text-sm text-offwhite/60">{criterion.isCore ? 'Quality score' : 'Optional category rating'}</p>
                            </div>
                            <div class="flex gap-4 items-center">
                                <button onclick={() => editingCriterionId = criterion.id} class="text-accent text-xs hover:underline">Edit</button>
                                {#if !criterion.isCore}
                                    <form method="POST" action="?/deleteCriterion" use:enhance={confirmDelete(`Delete ${criterion.name}? Every rating judges gave for it is deleted too.`)}>
                                        <input type="hidden" name="id" value={criterion.id} />
                                        <button class="text-red-300 text-xs hover:text-red-200">Delete</button>
                                    </form>
                                {/if}
                            </div>
                        </div>
                    {/if}
                {/each}
                {#if data.criteria.length === 0}
                    <p class="p-4 text-offwhite/50">No criteria yet.</p>
                {/if}
            </div>

            <Card>
                <form method="POST" action="?/createCriterion" use:enhance class="p-4 space-y-4">
                    <h3 class="font-bold text-lg">Add Optional Category</h3>
                    <Input name="name" label="Name" placeholder="e.g. Best Hardware Hack" required />
                    <Input name="order" label="Order" type="number" value="0" />
                    <p class="text-sm text-offwhite/60">Judges rate attempting teams 1-5. This does not add another quality criterion.</p>
                    <Button class="w-full font-bold text-castle-skyDeep">Create Criterion</Button>
                </form>
            </Card>
        </div>
    </section>
</div>
