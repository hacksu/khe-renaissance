<script lang="ts">
    import { onMount } from "svelte";

    let { children } = $props();
    let ready = $state(false);
    onMount(() => { ready = true; });
</script>

<div class="min-h-screen bg-castle-skyDeep text-white font-sans">
    <fieldset disabled={!ready} class="contents">
        {@render children()}
    </fieldset>
</div>
