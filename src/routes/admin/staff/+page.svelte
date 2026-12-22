<script lang="ts">
    import { enhance } from "$app/forms";
    import Button from "$components/Button.svelte";
    import Modal from "$components/Modal.svelte";
    import Icon from "@iconify/svelte";
    import { sendInvite } from "$lib/invite";
    import { invalidateAll } from "$app/navigation";
    import type { ActionData, PageData } from "./$types";

    let { data, form }: { data: PageData; form: ActionData } = $props();

    let showInviteModal = $state(false);
    let newStaffEmail = $state("");
    let isInviting = $state(false);
    let resendingId = $state<string | null>(null);

    type Member = PageData["staffMembers"][number];
    type Invite = PageData["pendingInvites"][number];

    async function inviteStaff() {
        if (!newStaffEmail) return;
        isInviting = true;
        try {
            await sendInvite(newStaffEmail, "staff");
            alert("Staff invitation sent!");
            showInviteModal = false;
            newStaffEmail = "";
        } catch (e) {
            alert((e as Error).message);
        } finally {
            isInviting = false;
            await invalidateAll();
        }
    }

    async function resendLink(recipient: { id: string; email: string }) {
        resendingId = recipient.id;
        try {
            await sendInvite(recipient.email, "staff");
            alert(`Magic link sent to ${recipient.email}`);
        } catch (e) {
            alert((e as Error).message);
        } finally {
            resendingId = null;
        }
    }

    let showRemoveModal = $state(false);
    let memberToRemove = $state<Member | null>(null);
    let removeForm: HTMLFormElement;

    function handleRemoveConfirm() {
        if (removeForm) removeForm.requestSubmit();
        showRemoveModal = false;
    }

    let showRevokeModal = $state(false);
    let inviteToRevoke = $state<Invite | null>(null);
    let revokeForm: HTMLFormElement;

    function handleRevokeConfirm() {
        if (revokeForm) revokeForm.requestSubmit();
        showRevokeModal = false;
    }
</script>

<form method="POST" action="?/removeStaff" bind:this={removeForm} use:enhance class="hidden">
    <input type="hidden" name="userId" value={memberToRemove?.id ?? ""} />
</form>

<form method="POST" action="?/revokeInvite" bind:this={revokeForm} use:enhance class="hidden">
    <input type="hidden" name="inviteId" value={inviteToRevoke?.id ?? ""} />
</form>

<div class="p-6 pt-24 min-h-screen">
    <div class="flex justify-between items-center mb-6">
        <div>
            <h1 class="text-2xl font-bold font-serif text-secondary">Staff Team</h1>
            <p class="text-secondary/70">Manage staff members and send invitations.</p>
        </div>
        <Button onclick={() => showInviteModal = true} class="bg-primary text-white">
            <Icon icon="mdi:plus" /> Invite Staff
        </Button>
    </div>

    {#if form?.error}
        <p role="alert" class="bg-red-500/20 border border-red-500/30 rounded-xl p-3 text-red-200 text-sm mb-4">{form.error}</p>
    {/if}

    <div class="bg-white/60 backdrop-blur-md rounded-xl border border-secondary/10 shadow-sm overflow-hidden mb-6">
        <table class="w-full text-left text-sm">
            <thead class="bg-secondary/5 border-b border-secondary/10 text-secondary/60 uppercase tracking-widest text-xs">
                <tr>
                    <th class="p-4 font-bold">Name</th>
                    <th class="p-4 font-bold">Email</th>
                    <th class="p-4 font-bold text-right">Actions</th>
                </tr>
            </thead>
            <tbody class="divide-y divide-secondary/5">
                {#each data.staffMembers as member}
                    <tr class="hover:bg-white/50 transition-colors">
                        <td class="p-4 font-bold text-secondary">{member.name}</td>
                        <td class="p-4 text-secondary/70">{member.email}</td>
                        <td class="p-4 text-right flex gap-1 justify-end">
                            <Button
                                class="text-xs py-1 px-3 bg-blue-50 hover:bg-blue-100 text-blue-600 border-none shadow-none disabled:opacity-50"
                                onclick={() => resendLink(member)}
                                disabled={resendingId === member.id}
                            >
                                {resendingId === member.id ? "Sending..." : "Resend Link"}
                            </Button>
                            <Button
                                class="text-xs py-1 px-3 bg-red-100 hover:bg-red-200 text-red-600 border-none shadow-none"
                                onclick={() => { memberToRemove = member; showRemoveModal = true; }}
                            >
                                Remove
                            </Button>
                        </td>
                    </tr>
                {/each}
                {#if data.staffMembers.length === 0}
                    <tr>
                        <td colspan="3" class="p-8 text-center text-secondary/40 italic">
                            No staff members found.
                        </td>
                    </tr>
                {/if}
            </tbody>
        </table>
    </div>

    {#if data.pendingInvites.length > 0}
        <h2 class="text-lg font-bold font-serif text-secondary mb-3">Pending Invitations</h2>
        <div class="bg-white/60 backdrop-blur-md rounded-xl border border-secondary/10 shadow-sm overflow-hidden">
            <table class="w-full text-left text-sm">
                <thead class="bg-secondary/5 border-b border-secondary/10 text-secondary/60 uppercase tracking-widest text-xs">
                    <tr>
                        <th class="p-4 font-bold">Email</th>
                        <th class="p-4 font-bold">Invited</th>
                        <th class="p-4 font-bold text-right">Actions</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-secondary/5">
                    {#each data.pendingInvites as invite}
                        <tr class="hover:bg-white/50 transition-colors">
                            <td class="p-4 text-secondary">{invite.email}</td>
                            <td class="p-4 text-secondary/50">{new Date(invite.createdAt).toLocaleDateString()}</td>
                            <td class="p-4 text-right flex gap-1 justify-end">
                                <Button
                                    class="text-xs py-1 px-3 bg-blue-50 hover:bg-blue-100 text-blue-600 border-none shadow-none disabled:opacity-50"
                                    onclick={() => resendLink(invite)}
                                    disabled={resendingId === invite.id}
                                >
                                    {resendingId === invite.id ? "Sending..." : "Resend Link"}
                                </Button>
                                <Button
                                    class="text-xs py-1 px-3 bg-red-100 hover:bg-red-200 text-red-600 border-none shadow-none"
                                    onclick={() => { inviteToRevoke = invite; showRevokeModal = true; }}
                                >
                                    Revoke
                                </Button>
                            </td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    {/if}
</div>

<Modal
    open={showRemoveModal}
    title="Remove Staff Member"
    message={`Are you sure you want to remove ${memberToRemove?.name}? Their role will be reverted to a regular user.`}
    onConfirm={handleRemoveConfirm}
    onCancel={() => showRemoveModal = false}
/>

<Modal
    open={showRevokeModal}
    title="Revoke Invitation"
    message={`Are you sure you want to revoke the invitation for ${inviteToRevoke?.email}?`}
    onConfirm={handleRevokeConfirm}
    onCancel={() => showRevokeModal = false}
/>

<Modal
    open={showInviteModal}
    title="Invite Staff Member"
    confirmText={isInviting ? "Sending..." : "Send Invitation"}
    onConfirm={inviteStaff}
    onCancel={() => showInviteModal = false}
>
    <div class="space-y-4">
        <p class="text-sm text-white/70">
            Enter the staff member's email address. They will receive a magic link to log in with staff access.
        </p>
        <div>
            <label for="new-staff-email" class="text-xs font-bold text-white/70 uppercase tracking-wider block mb-1">Email Address</label>
            <input
                id="new-staff-email"
                bind:value={newStaffEmail}
                type="email"
                placeholder="staff@example.com"
                class="w-full rounded-md border-white/20 bg-white/10 text-white shadow-sm focus:border-accent focus:ring-accent text-sm placeholder-white/50"
            />
        </div>
    </div>
</Modal>
