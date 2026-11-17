import { redirect, fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { prisma } from '$lib/server/prisma';
import { Judging, JudgingInputError, SERVER_BUSY_MESSAGE, isServerBusy } from '$lib/server/judging';
import { Role } from '$lib/server/external_roles';
import { auth } from '$lib/server/auth';

export const load: PageServerLoad = async ({ params, parent }) => {
    const { session } = await parent();
    if (!session) throw redirect(301, '/auth/login');

    const [visit, optionalCriteria] = await Promise.all([
        prisma.tableVisit.findUnique({
            where: { id: params.id },
            include: {
                project: { select: { id: true, name: true, tableNumber: true, trackId: true, Track: { select: { name: true } } } }
            }
        }),
        prisma.judgingCriterion.findMany({
            where: { optional: true },
            orderBy: { order: 'asc' }
        })
    ]);

    if (!visit || visit.judgeId !== session.user.id || visit.status !== 'active') {
        throw redirect(303, '/judge');
    }

    return { visit, optionalCriteria };
};

export const actions: Actions = {
    submit: async ({ request, params }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return fail(401);
        if (session.user.role !== Role.JUDGE) return fail(403);

        const form = await request.formData();
        const feedback = (form.get('feedback') as string) ?? '';

        if (!feedback.trim()) {
            return fail(400, { message: 'Feedback is required.', feedback });
        }

        const categoryScores = [...form.entries()]
            .filter(([key]) => key.startsWith('category_'))
            .map(([key, value]) => ({ criterionId: key.slice('category_'.length), score: Number(value) }));
        if (categoryScores.some(({ score }) => !Number.isInteger(score) || score < 1 || score > 5)) {
            return fail(400, { message: 'Rate each category you checked from 1 to 5.', feedback });
        }

        const trackFitRaw = form.get('trackFitScore') as string | null;
        const trackFitScore = trackFitRaw ? Number(trackFitRaw) : null;
        if (trackFitScore !== null && (!Number.isInteger(trackFitScore) || trackFitScore < 1 || trackFitScore > 5)) {
            return fail(400, { message: 'Track Fit must be a rating from 1 to 5.', feedback });
        }
        const shownTrackId = (form.get('shownTrackId') as string | null) || null;

        const themeAttempted = form.get('themeAttempted') === 'on';
        const themeScoreRaw = form.get('themeScore') as string | null;
        const themeScore = themeAttempted && themeScoreRaw ? Number(themeScoreRaw) : null;

        let result;
        try {
            result = await Judging.submitFeedback(session.user.id, params.id, {
                feedback: feedback.trim(),
                categoryScores,
                trackFitScore,
                shownTrackId,
                themeAttempted,
                themeScore
            });
        } catch (e) {
            if (e instanceof JudgingInputError) return fail(409, { message: e.message, feedback });
            if (isServerBusy(e)) return fail(503, { message: SERVER_BUSY_MESSAGE, feedback });
            console.error(e);
            return fail(500, { message: 'Failed to submit feedback.', feedback });
        }

        if (result.comparison) {
            throw redirect(303, `/judge/compare/${result.comparison.id}`);
        }

        throw redirect(303, '/judge');
    }
};
