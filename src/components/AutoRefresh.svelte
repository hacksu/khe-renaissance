<script lang="ts">
    import { invalidateAll } from "$app/navigation";
    import { keepFresh } from "judging-core/refresh";

    let { every }: { every: number } = $props();
    let connected = $state(true);

    $effect(() => keepFresh(invalidateAll, every, (value) => (connected = value)));
</script>

{#if !connected}
    <p role="status" class="fixed top-3 left-1/2 -translate-x-1/2 z-50 w-max max-w-[90vw] rounded-xl border border-castle-torchAmber/60 bg-castle-mortar px-4 py-2 text-sm text-castle-torchAmber shadow-lg">
        Connection lost. Showing the last update and retrying.
    </p>
{/if}
