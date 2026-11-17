import { redirect, fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { Judging, SERVER_BUSY_MESSAGE, isServerBusy } from '$lib/server/judging';
import { Settings } from '$lib/server/settings';
import { Role } from '$lib/server/external_roles';
import { auth } from '$lib/server/auth';

export const load: PageServerLoad = async ({ params, parent }) => {
    const { session } = await parent();
    if (!session) throw redirect(301, '/auth/login');

    let result;
    try {
        result = await Judging.getActiveVisit(session.user.id, params.id);
    } catch {
        throw redirect(303, '/judge');
    }

    const timePerTable = await Settings.getTimePerTable();

    return {
        visit: result.visit,
        criteria: result.criteria,
        timePerTable,
        hasPrevious: result.hasPrevious
    };
};

export const actions: Actions = {
    missing: async ({ request, params }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return fail(401, { message: 'Please sign in again.' });
        if (session.user.role !== Role.JUDGE) return fail(403, { message: 'Only judges can report a missing team.' });
        try {
            if (!await Judging.reportMissing(session.user.id, params.id)) {
                return fail(409, { message: 'This visit is no longer available. Return to the dashboard.' });
            }
        } catch (e) {
            if (isServerBusy(e)) return fail(503, { message: SERVER_BUSY_MESSAGE });
            console.error(e);
            return fail(500, { message: 'Failed to report the missing team.' });
        }
        throw redirect(303, '/judge');
    },
    end: async ({ request, params }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return fail(401, { message: 'Please sign in again.' });
        if (session.user.role !== Role.JUDGE) return fail(403, { message: 'Only judges can end a visit.' });
        throw redirect(303, `/judge/table/${params.id}/feedback`);
    }
};
