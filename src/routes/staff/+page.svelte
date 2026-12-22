<script lang="ts">
    import { enhance } from "$app/forms";
    import Icon from "@iconify/svelte";
    import Button from "$components/Button.svelte";
    import Card from "$components/Card.svelte";
    import Divider from "$components/Divider.svelte";
    import Input from "$components/form/Input.svelte";
    import Modal from "$components/Modal.svelte";
    import { Utils } from "$lib/util";
    import { toCsv } from "$lib/exportUtils";
    import AutoRefresh from "$components/AutoRefresh.svelte";
    import BulkEmailStatus from "$components/BulkEmailStatus.svelte";

    const { data, form } = $props();

    let term = $state("");
    let statusFilter = $state<'all' | 'checked-in' | 'approved' | 'submitted' | 'not-submitted'>('all');
    let emailExportFilter = $state<'all' | 'approved' | 'submitted' | 'not-submitted'>('all');

    let showDeleteModal = $state(false);
    let applicationToDelete = $state<string | null>(null);
    let deleteForm: HTMLFormElement;

    const searchedApplications = $derived(
        data.applications
            .filter(app => {
                const fullName = `${app.firstName} ${app.lastName}`.toLowerCase();
                const email = app.email.toLowerCase();
                const searchTerm = term.toLowerCase();
                return fullName.includes(searchTerm) || email.includes(searchTerm);
            })
            .filter(app => {
                if (statusFilter === 'checked-in') return app.checkedIn;
                if (statusFilter === 'approved') return app.approved && !app.checkedIn;
                if (statusFilter === 'submitted') return app.submitted && !app.approved;
                if (statusFilter === 'not-submitted') return !app.submitted;
                return true;
            })
    )

    function downloadFile(content: string, filename: string, type: string) {
        const blob = new Blob([content], { type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    function downloadExport(records: Record<string, unknown>[], baseName: string) {
        downloadFile(toCsv(records), `${baseName}.csv`, 'text/csv');
        downloadFile(JSON.stringify(records, null, 2), `${baseName}.json`, 'application/json');
    }

    function exportEmails() {
        let emailsToExport = data.applications;

        if (emailExportFilter === 'approved') {
            emailsToExport = emailsToExport.filter(app => app.approved);
        } else if (emailExportFilter === 'submitted') {
            emailsToExport = emailsToExport.filter(app => app.submitted && !app.approved);
        } else if (emailExportFilter === 'not-submitted') {
            emailsToExport = emailsToExport.filter(app => !app.submitted);
        }

        const records = emailsToExport
            .map(app => ({
                email: (app.email || '').trim() || (app.user.email || '').trim(),
                firstName: app.firstName,
                lastName: app.lastName,
            }))
            .filter(r => r.email);

        if (records.length === 0) {
            alert(`No emails found for ${emailExportFilter} applications`);
            return;
        }

        const date = new Date().toISOString().split('T')[0];
        downloadExport(records, `${emailExportFilter}-emails-${date}`);
    }

    function exportIdeas() {
        const records = data.applications
            .filter(app => app.projectIdea)
            .map(app => ({
                firstName: app.firstName,
                lastName: app.lastName,
                projectIdea: app.projectIdea,
            }));

        if (records.length === 0) {
            alert('No project ideas to export');
            return;
        }

        const date = new Date().toISOString().split('T')[0];
        downloadExport(records, `project-ideas-${date}`);
    }

    function exportNames() {
        const records = data.applications
            .filter(app => app.checkedIn)
            .map(app => ({
                firstName: app.firstName,
                lastName: app.lastName,
            }));

        if (records.length === 0) {
            alert('No checked-in participants to export');
            return;
        }

        const date = new Date().toISOString().split('T')[0];
        downloadExport(records, `checked-in-participants-${date}`);
    }

    function handleDeleteConfirm() {
        if (deleteForm) deleteForm.requestSubmit();
        showDeleteModal = false;
    }

    let showReminderModal = $state(false);
    let reminderForm: HTMLFormElement;

    function handleReminderConfirm() {
        if (reminderForm) reminderForm.requestSubmit();
        showReminderModal = false;
    }
</script>

{#if data.reminderRun?.running}
    <AutoRefresh every={3_000} />
{/if}

<Modal
    open={showDeleteModal}
    title="Delete Application"
    message="Are you sure you want to delete this application? This action cannot be undone."
    onConfirm={handleDeleteConfirm}
    onCancel={() => showDeleteModal = false}
/>

<form method="POST" action="?/delete" bind:this={deleteForm} use:enhance class="hidden">
    <input type="hidden" name="id" value={applicationToDelete} />
</form>

<Modal
    open={showReminderModal}
    title="Send Reminder Emails"
    message="Are you sure you want to send reminder emails to ALL users who haven't submitted an application? This cannot be undone."
    onConfirm={handleReminderConfirm}
    onCancel={() => showReminderModal = false}
/>

<form method="POST" action="?/sendReminders" bind:this={reminderForm} use:enhance class="hidden">
</form>

<div class="min-h-screen flex">
    <div class="p-2 mt-24 w-full h-full">
        {#if form?.message}
            <p role="alert" class="bg-red-500/20 border border-red-500/30 rounded-xl p-3 text-red-200 text-sm mb-4">{form.message}</p>
        {/if}
        <BulkEmailStatus run={data.reminderRun} label="Reminder emails" />
        <div class="mb-4 p-6 bg-white border border-gray-200 rounded-lg shadow-sm">
            <div class="flex flex-wrap justify-between items-center gap-3 mb-4">
                <h2 class="text-lg font-semibold text-gray-800">Applications</h2>
                <div class="flex gap-2 items-center flex-wrap">
                    <select
                        bind:value={emailExportFilter}
                        class="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-primary"
                    >
                        <option value="all">All</option>
                        <option value="approved">Approved</option>
                        <option value="submitted">Submitted</option>
                        <option value="not-submitted">Not Submitted</option>
                    </select>
                    <button
                        onclick={exportEmails}
                        class="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-md hover:bg-blue-700 transition-colors"
                    >
                        Export Emails
                    </button>
                    <button
                        onclick={exportIdeas}
                        class="px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-md hover:bg-green-700 transition-colors"
                    >
                        Export Project Ideas
                    </button>
                    <button
                        onclick={exportNames}
                        class="px-4 py-2 bg-purple-600 text-white text-sm font-medium rounded-md hover:bg-purple-700 transition-colors"
                    >
                        Export Names
                    </button>
                    <a
                        href="/staff/export"
                        class="px-4 py-2 bg-purple-600 text-white text-sm font-medium rounded-md hover:bg-purple-700 transition-colors"
                    >
                        Export Participants
                    </a>
                    <button
                        onclick={() => showReminderModal = true}
                        disabled={data.reminderRun?.running}
                        class="px-4 py-2 bg-yellow-600 text-white text-sm font-medium rounded-md hover:bg-yellow-700 transition-colors"
                    >
                        Send Reminder Emails
                    </button>
                </div>
            </div>
            <div class="mb-4 flex gap-2 flex-wrap justify-center">
                <h2 class="text-lg font-semibold text-gray-800 mr-4 justify-left">Filter by Status:</h2>
                <button
                    onclick={() => statusFilter = 'all'}
                    class="px-4 py-2 rounded-md text-sm font-medium transition-colors {statusFilter === 'all' ? 'bg-gray-800 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}"
                >
                    All
                </button>
                <button
                    onclick={() => statusFilter = 'checked-in'}
                    class="px-4 py-2 rounded-md text-sm font-medium transition-colors {statusFilter === 'checked-in' ? 'bg-blue-600 text-white' : 'bg-blue-100 text-blue-700 hover:bg-blue-200'}"
                >
                    Checked In
                </button>
                <button
                    onclick={() => statusFilter = 'approved'}
                    class="px-4 py-2 rounded-md text-sm font-medium transition-colors {statusFilter === 'approved' ? 'bg-green-600 text-white' : 'bg-green-100 text-green-700 hover:bg-green-200'}"
                >
                    Approved
                </button>
                <button
                    onclick={() => statusFilter = 'submitted'}
                    class="px-4 py-2 rounded-md text-sm font-medium transition-colors {statusFilter === 'submitted' ? 'bg-yellow-600 text-white' : 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200'}"
                >
                    Submitted
                </button>
                <button
                    onclick={() => statusFilter = 'not-submitted'}
                    class="px-4 py-2 rounded-md text-sm font-medium transition-colors {statusFilter === 'not-submitted' ? 'bg-red-600 text-white' : 'bg-red-100 text-red-700 hover:bg-red-200'}"
                >
                    Not Submitted
                </button>
        </div>
        </div>

        <div class="mb-4 flex gap-2 items-center">
            <Input placeholder="Search by name or email" bind:value={term} class="flex-1" />
        </div>

        <div class="mt-2 gap-2 flex flex-col sm:grid sm:grid-cols-3">
            {#if searchedApplications.length === 0}
                <p class="sm:col-span-3 p-12 text-center text-offwhite/60">{data.applications.length === 0 ? 'No applications yet.' : 'No applications match this search and filter.'}</p>
            {/if}
            {#each searchedApplications as application (application.id)}
                <Card>
                    <div class="p-2 flex flex-col">
                        <div class="flex justify-between items-start">
                            <div>
                                <h3 class="font-bold text-xl break-all">{application.user.email}</h3>
                                <p class="text-xs text-gray-500">{application.id}</p>
                            </div>
                            <button
                                type="button"
                                class="text-gray-400 hover:text-red-600 transition-colors p-1"
                                onclick={() => {
                                    applicationToDelete = application.id;
                                    showDeleteModal = true;
                                }}
                                title="Delete Application"
                            >
                                <Icon icon="mdi:trash-can-outline" width="20" height="20" />
                            </button>
                        </div>
                        <Divider>Personal</Divider>
                        <div class="flex justify-between">
                            <p>Name:</p>
                            <p class="font-semibold">{Utils.concatExclude(" ", application.firstName, application.lastName) || "EMPTY"}</p>
                        </div>
                        <div class="flex justify-between"><p>Gender:</p><p>{application.gender}</p></div>
                        <div class="flex justify-between"><p>Pronouns:</p><p>{application.pronouns}</p></div>
                        <div class="flex justify-between"><p>Phone:</p><p>{application.phoneNumber}</p></div>
                        <div class="flex justify-between"><p>Country of Residence:</p><p>{application.countryOfResidence}</p></div>
                        <div class="flex justify-between"><p>Dietary Restrictions:</p><p>{application.dietaryRestriction}</p></div>
                        <Divider>Education</Divider>
                        <div class="flex justify-between"><p>Field of Study:</p><p>{application.fieldOfStudy}</p></div>
                        <div class="flex justify-between"><p>Level of Study:</p><p>{application.levelOfStudy}</p></div>
                        <div class="flex justify-between"><p>School:</p><p>{application.school}</p></div>
                        <Divider>Portfolio</Divider>
                        <div class="flex justify-between"><p>Github:</p><p>{application.githubUrl}</p></div>
                        <div class="flex justify-between"><p>Personal:</p><p>{application.personalUrl}</p></div>
                         <div class="flex justify-between items-center">
                            <p>Resume:</p>
                            {#if application.hasResume}
                                <a
                                    href={`/staff/resume/${application.id}`}
                                    target="_blank"
                                    class="text-blue-600 hover:text-blue-800 underline text-sm"
                                >
                                    Download PDF
                                </a>
                            {:else}
                                <p class="text-sm text-gray-400 italic">Not Submitted</p>
                            {/if}
                        </div>
                        {#if application.projectIdea}
                            <div class="mt-2">
                                <p class="text-sm font-semibold mb-1">Project Idea:</p>
                                <div class="max-h-32 overflow-y-auto rounded border border-gray-600 bg-black/20 p-2">
                                    <p class="text-sm text-white whitespace-pre-wrap">{application.projectIdea}</p>
                                </div>
                            </div>
                        {/if}
                        <Divider>MLH</Divider>
                        <div class="flex justify-between"><p>MLH Authorization:</p><p class={``}>{application.mlhAuthorization ? "Yes" : "No"}</p></div>
                        <div class="flex justify-between"><p>MLH Code Of Conduct:</p><p>{application.mlhCodeOfConduct ? "Yes" : "No"}</p></div>
                        <div class="flex justify-between"><p>MLH Emails:</p><p>{application.mlhEmails ? "Yes" : "No"}</p></div>

                        <Divider />
                        <div class="flex gap-2 flex-wrap">
                            {#if application.submitted}
                                <form class="w-full" method="POST" use:enhance={() => {
                                    return async ({ update }) => {
                                        await update({ reset: false })
                                    }
                                }}>
                                    <div class="flex gap-2 w-full">
                                        <input name="id" class="hidden" value={application.id} />
                                        {#if application.approved}
                                            <Button type="submit" formaction="?/approve">Un-approve</Button>
                                            {#if application.checkedIn}
                                                <Button type="submit" formaction="?/unCheckIn" class="bg-green-600 hover:bg-red-600">Checked In</Button>
                                            {:else}
                                                <Button type="submit" formaction="?/checkIn">Check In</Button>
                                            {/if}
                                        {:else}
                                            <Button type="submit" formaction="?/approve">Approve</Button>
                                        {/if}
                                    </div>
                                </form>
                            {/if}
                        </div>
                    </div>
                </Card>
            {/each}
        </div>
    </div>
</div>
