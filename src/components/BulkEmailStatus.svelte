<script lang="ts">
    let { run, label }: { run: { total: number; sent: number; failed: number; running: boolean } | null; label: string } = $props();
</script>

{#if run}
    <p role="status" class="text-sm rounded-xl border p-3 mb-4 {run.failed > 0 ? 'bg-red-500/20 border-red-500/30 text-red-200' : 'bg-castle-torchAmber/10 border-castle-torchAmber/40 text-castle-torchAmber'}">
        {#if run.total === 0}
            {label}: nobody to email.
        {:else if run.running}
            {label}: sending {run.sent + run.failed + 1} of {run.total}. You can leave this page.
        {:else}
            {label}: {run.sent} of {run.total} sent.
        {/if}
        {#if run.failed > 0}{run.failed} failed; see the server log.{/if}
    </p>
{/if}
