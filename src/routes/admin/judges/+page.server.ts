import type { Actions, PageServerLoad } from "./$types";
import { fail } from "@sveltejs/kit";
import { Judging } from "$lib/server/judging";
import { capacityOutlook } from "judging-core/capacity";
import { parseTableList } from "judging-core/tables";
import { prisma } from "$lib/server/prisma";
import { Settings } from "$lib/server/settings";
import { auth } from '$lib/server/auth';
import { pendingInvites, removeRole, revokeInvite } from '$lib/server/invites';
import { Role } from '$lib/server/roles';

export const load: PageServerLoad = async () => {
    const [judges, timePerTable, tracks, inputs, manual, invites] = await Promise.all([
        Judging.getAllJudges(),
        Settings.getTimePerTable(),
        prisma.track.findMany({ orderBy: { name: 'asc' } }),
        Judging.capacityInputs(),
        Judging.manualOverview(),
        pendingInvites(Role.JUDGE)
    ]);
    const capacity = inputs.endsAt ? capacityOutlook({ ...inputs, endsAt: inputs.endsAt }) : null;
    return { judges, timePerTable, tracks, capacity, manual, pendingInvites: invites };
};

export const actions: Actions = {
    release: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return fail(401, { error: 'Please sign in again.' });
        if (session.user.role !== 'staff') return fail(403, { error: 'Only staff can release a visit.' });
        const visitId = (await request.formData()).get('visitId');
        if (typeof visitId !== 'string' || !visitId) return fail(400, { error: 'Missing visit' });
        try {
            if (!await Judging.releaseVisit(visitId)) {
                return fail(409, { error: 'This visit has already ended or been replaced.' });
            }
            return { success: true };
        } catch (e) {
            console.error(e);
            return fail(500, { error: 'Failed to release the visit.' });
        }
    },
    updateTrack: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session || session.user.role !== 'staff') return fail(401, { error: 'Unauthorized' });

        const form = await request.formData();
        const userId = form.get("userId") as string;
        const judgeTrackId = form.get("judgeTrackId") as string;

        if (!userId) return fail(400, { missing: true });

        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user || user.role !== 'judge') return fail(400, { error: 'User not found or is not a judge' });

        try {
            await Judging.setJudgeTrack(userId, judgeTrackId || null);
            return { success: true };
        } catch (e) {
            console.error(e);
            return fail(500, { error: "Failed to update judge track" });
        }
    },
    setManualMode: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session || session.user.role !== 'staff') return fail(401, { error: 'Unauthorized' });
        const form = await request.formData();
        const userId = form.get("userId") as string;
        const manualMode = form.get("manualMode") === "true";

        if (!userId) return fail(400, { missing: true });

        try {
            await Judging.setManualMode(userId, manualMode);
            return { success: true };
        } catch (e) {
            console.error(e);
            return fail(500, { error: "Failed to update manual mode" });
        }
    },
    setManualTables: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session || session.user.role !== 'staff') return fail(401, { error: 'Unauthorized' });
        const form = await request.formData();
        const userId = form.get("userId") as string;
        if (!userId) return fail(400, { missing: true });

        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user || user.role !== 'judge') return fail(400, { error: 'User not found or is not a judge' });

        const { listed, ranged, invalid } = parseTableList(String(form.get("tables") ?? ""));
        if (invalid.length) return fail(400, { error: `Not a table number or range: ${invalid.join(', ')}` });
        const projects = await prisma.project.findMany({
            where: { tableNumber: { in: [...listed, ...ranged] } },
            select: { id: true, tableNumber: true, tableVisits: { where: { judgeId: userId, status: 'completed' }, select: { id: true } } }
        });
        const found = new Set(projects.map((p) => p.tableNumber));
        const unknown = listed.filter((t) => !found.has(t));
        if (unknown.length) return fail(400, { error: `No team at table ${unknown.join(', ')}` });
        const judged = projects.filter((p) => p.tableVisits.length > 0);

        try {
            await Judging.setManualTables(userId, projects.filter((p) => p.tableVisits.length === 0).map((p) => p.id));
            return {
                success: true,
                notice: judged.length ? `${user.name} already judged table ${judged.map((p) => p.tableNumber).join(', ')}, so it was skipped.` : null
            };
        } catch (e) {
            console.error(e);
            return fail(500, { error: "Failed to save the judge's tables" });
        }
    },
    removeJudge: async ({ request }) => {
        const userId = (await request.formData()).get("userId");
        if (typeof userId !== 'string' || !userId) return fail(400, { error: 'Missing judge' });
        try {
            if (!await removeRole(userId, Role.JUDGE)) return fail(400, { error: 'User not found or is not a judge' });
            await Judging.releaseJudge(userId);
            return { success: true };
        } catch (e) {
            console.error(e);
            return fail(500, { error: "Failed to remove judge" });
        }
    },
    revokeInvite: async ({ request }) => {
        const inviteId = (await request.formData()).get("inviteId");
        if (typeof inviteId !== 'string' || !inviteId) return fail(400, { error: 'Missing invitation' });
        await revokeInvite(inviteId, Role.JUDGE);
        return { success: true };
    }
};
