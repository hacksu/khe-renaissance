<script lang="ts">
    import { page } from "$app/stores";

    const title = $derived(
        $page.status === 404 ? "Page not found" : $page.status === 403 ? "Not a judge account" : "Something went wrong"
    );
    const message = $derived(
        $page.status === 404 ? "This page does not exist."
        : $page.status === 403 ? $page.error?.message
        : "Your last submitted answers are saved. Try again in a moment, or find a staff member."
    );
</script>

<div class="max-w-md mx-auto p-4 min-h-screen flex flex-col justify-center gap-4 text-center">
    <h1 class="text-2xl font-bold text-white">{title}</h1>
    <p class="text-white/70">{message}</p>
    <a href="/judge" data-sveltekit-reload class="w-full py-3.5 px-6 bg-white text-castle-skyDeep font-bold rounded-xl hover:bg-white/90">Back to the dashboard</a>
</div>
