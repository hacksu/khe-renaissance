import { redirect, fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { Judging, JudgingInputError, SERVER_BUSY_MESSAGE, isServerBusy } from '$lib/server/judging';
import { Role } from '$lib/server/external_roles';
import { auth } from '$lib/server/auth';

export const load: PageServerLoad = async ({ params, parent }) => {
    const { session } = await parent();

    let result;
    try {
        result = await Judging.getComparison(session.user.id, params.id);
    } catch {
        throw redirect(303, '/judge');
    }
    if (result.submitted) {
        const next = await Judging.nextPendingComparison(session.user.id);
        throw redirect(303, next ? `/judge/compare/${next.id}` : '/judge');
    }

    return {
        comparison: result.comparison,
        criteria: result.criteria
    };
};

export const actions: Actions = {
    submit: async ({ request, params }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return fail(401, { message: 'Please sign in again.' });
        if (session.user.role !== Role.JUDGE) return fail(403, { message: 'Only judges can compare teams.' });

        const form = await request.formData();
        const results = [...form.entries()]
            .filter(([key]) => key.startsWith('result_'))
            .map(([key, value]) => ({ criterionId: key.slice('result_'.length), winner: String(value) }));

        try {
            await Judging.submitComparison(session.user.id, params.id, results);
        } catch (e) {
            if (e instanceof JudgingInputError) return fail(400, { message: e.message });
            if (isServerBusy(e)) return fail(503, { message: SERVER_BUSY_MESSAGE });
            console.error(e);
            return fail(500, { message: 'Failed to submit comparison.' });
        }

        const next = await Judging.nextPendingComparison(session.user.id);
        throw redirect(303, next ? `/judge/compare/${next.id}` : '/judge');
    }
};
