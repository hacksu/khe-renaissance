import { redirect, fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { Final, Judging, SERVER_BUSY_MESSAGE, isServerBusy } from '$lib/server/judging';
import { prisma } from '$lib/server/prisma';
import { Role } from '$lib/server/external_roles';
import { auth } from '$lib/server/auth';
import { Settings } from '$lib/server/settings';

export const load: PageServerLoad = async ({ parent }) => {
    const { session } = await parent();

    const judge = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { manualMode: true, judgeTrack: { select: { id: true, name: true } } }
    });
    const judgeTrack = judge?.manualMode ? null : judge?.judgeTrack ?? null;
    const manualMode = judge?.manualMode ?? false;

    let baseVisit;
    try {
        baseVisit = await Judging.assignNextTable(session.user.id);
    } catch (e) {
        if (!isServerBusy(e)) throw e;
        return { visit: null, judgeTrack, manualMode, busy: null, expectedMinutes: null, final: null, pendingComparisonId: null, serverBusy: true };
    }

    const pendingComparisonId = (await Judging.nextPendingComparison(session.user.id))?.id ?? null;

    if (!baseVisit) {
        const final = await Final.forJudge(session.user.id);
        return { visit: null, judgeTrack, manualMode, busy: null, expectedMinutes: null, final: final.started || final.roundOneClosed ? final : null, pendingComparisonId, serverBusy: false };
    }

    const visit = await prisma.tableVisit.findFirst({
        where: { id: baseVisit.id, status: { in: ['assigned', 'active'] } },
        include: {
            project: { select: { id: true, name: true, tableNumber: true, trackId: true } }
        }
    });

    const busy = visit?.status === 'assigned' ? await Judging.tableOccupant(session.user.id, visit.projectId) : null;
    const timePerTable = await Settings.getTimePerTable();
    const [{ now }] = await prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    const expectedMinutes = busy && timePerTable !== null
        ? busy.startedAt
            ? Math.max(0, Math.ceil((busy.startedAt.getTime() + timePerTable * 60_000 - now.getTime()) / 60_000))
            : timePerTable
        : null;
    return { visit, judgeTrack, manualMode, busy, expectedMinutes, final: null, pendingComparisonId, serverBusy: false };
};

export const actions: Actions = {
    missing: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return fail(401, { message: 'Please sign in again.' });
        if (session.user.role !== Role.JUDGE) return fail(403, { message: 'Only judges can report a missing team.' });
        const visitId = (await request.formData()).get('visitId');
        if (typeof visitId !== 'string') return fail(400, { message: 'Missing visit.' });
        try {
            if (!await Judging.reportMissing(session.user.id, visitId)) {
                return fail(409, { message: 'This visit changed or the table is busy. Check your current table below.' });
            }
        } catch (e) {
            if (isServerBusy(e)) return fail(503, { message: SERVER_BUSY_MESSAGE });
            console.error(e);
            return fail(500, { message: 'Failed to report the missing team.' });
        }
        throw redirect(303, '/judge');
    },
    start: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return fail(401, { message: 'Please sign in again.' });
        if (session.user.role !== Role.JUDGE) return fail(403, { message: 'Only judges can start a visit.' });

        const form = await request.formData();
        const visitId = form.get('visitId');
        if (typeof visitId !== 'string' || !visitId) return fail(400, { message: 'Missing visit.' });

        let visit;
        try {
            visit = await Judging.startJudging(session.user.id, visitId);
        } catch (e) {
            if (isServerBusy(e)) return fail(503, { message: SERVER_BUSY_MESSAGE });
            console.error(e);
            return fail(500, { message: 'Failed to start judging.' });
        }
        if (!visit) return fail(409, { message: 'This assignment changed or the table is busy. Check your current table below.' });
        throw redirect(303, `/judge/table/${visit.id}`);
    }
};
