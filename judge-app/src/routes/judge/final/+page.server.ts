import { redirect, fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { Final, JudgingInputError, SERVER_BUSY_MESSAGE, isServerBusy } from '$lib/server/judging';
import { Role } from '$lib/server/external_roles';
import { auth } from '$lib/server/auth';

export const load: PageServerLoad = async ({ parent }) => {
    const { session } = await parent();
    if (!session) throw redirect(301, '/auth/login');
    const final = await Final.forJudge(session.user.id);
    if (!final.started) throw redirect(303, '/judge');
    return { final };
};

export const actions: Actions = {
    vote: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return fail(401, { message: 'Please sign in again.' });
        if (session.user.role !== Role.JUDGE) return fail(403, { message: 'Only judges can vote.' });

        const form = await request.formData();
        const picks = [1, 2, 3]
            .map((place) => form.get(`place_${place}`))
            .filter((value): value is string => typeof value === 'string' && value !== '');
        try {
            await Final.submitBallot(session.user.id, picks, form.get('watchedAll') === 'on');
        } catch (e) {
            if (e instanceof JudgingInputError) return fail(400, { message: e.message });
            if (isServerBusy(e)) return fail(503, { message: SERVER_BUSY_MESSAGE });
            console.error(e);
            return fail(500, { message: 'Failed to save your vote.' });
        }
        throw redirect(303, '/judge/final');
    }
};
