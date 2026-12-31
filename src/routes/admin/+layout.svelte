<script lang="ts">
    import { page } from "$app/stores";
    import Icon from "@iconify/svelte";
    import { onMount } from "svelte";

    let ready = false;
    onMount(() => { ready = true; });

    let links = [
        { href: "/admin/judges", label: "Judges", icon: "mdi:account-group" },
        { href: "/admin/scores", label: "Results", icon: "mdi:podium" },
        { href: "/admin/staff", label: "Staff", icon: "mdi:shield-account" },
        { href: "/admin/config", label: "Event", icon: "mdi:wrench" },
        { href: "/admin/site", label: "Site", icon: "mdi:web" },
        { href: "/staff", label: "Applicants", icon: "mdi:badge-account-horizontal" },
    ];
</script>

<div class="min-h-screen flex flex-col relative pb-20">
    <div class="flex-1">
        <fieldset disabled={!ready} class="contents">
            <slot />
        </fieldset>
    </div>

    <div class="fixed bottom-0 w-full bg-castle-mortar/95 backdrop-blur-md border-t border-castle-stoneMid/30 shadow-lg z-50">
        <div class="max-w-4xl mx-auto flex justify-around p-2">
            {#each links as link}
                {@const active = $page.url.pathname === link.href || $page.url.pathname.startsWith(link.href)}
                <a
                    href={link.href}
                    class="flex flex-col items-center justify-center p-2 rounded-xl transition-all duration-200 group
                    {active ? 'text-castle-torchOrange bg-castle-torchOrange/10' : 'text-castle-stoneLight hover:text-castle-torchYellow hover:bg-castle-stoneMid/30'}"
                >
                    <Icon icon={link.icon} width="24" height="24" class="mb-1 transition-transform group-active:scale-95 {active ? 'scale-110' : ''}" />
                    <span class="text-[10px] font-bold uppercase tracking-wider">{link.label}</span>
                </a>
            {/each}
        </div>
    </div>
</div>
