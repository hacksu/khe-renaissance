import { redirect, fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { prisma } from '$lib/server/prisma';
import { Judging, JudgingInputError, SERVER_BUSY_MESSAGE, isServerBusy } from '$lib/server/judging';
import { Role } from '$lib/server/external_roles';
import { auth } from '$lib/server/auth';

const isRating = (score: number) => Number.isInteger(score) && score >= 1 && score <= 5;

export const load: PageServerLoad = async ({ params, parent }) => {
    const { session } = await parent();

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
        if (!session) return fail(401, { message: 'Please sign in again. Copy your feedback first.', feedback: '' });
        if (session.user.role !== Role.JUDGE) return fail(403, { message: 'Only judges can submit feedback.', feedback: '' });

        const form = await request.formData();
        const feedback = (form.get('feedback') as string) ?? '';

        if (!feedback.trim()) {
            return fail(400, { message: 'Feedback is required.', feedback });
        }

        const categoryScores = [...form.entries()]
            .filter(([key]) => key.startsWith('category_'))
            .map(([key, value]) => ({ criterionId: key.slice('category_'.length), score: Number(value) }));
        if (categoryScores.some(({ score }) => !isRating(score))) {
            return fail(400, { message: 'Rate each category you checked from 1 to 5.', feedback });
        }

        const shownTrackId = (form.get('shownTrackId') as string | null) || null;
        const trackFitScore = shownTrackId === null ? null : Number(form.get('trackFitScore'));
        if (trackFitScore !== null && !isRating(trackFitScore)) {
            return fail(400, { message: 'Rate Track Fit from 1 to 5.', feedback });
        }

        const themeAttempted = form.get('themeAttempted') === 'on';
        const themeScore = themeAttempted ? Number(form.get('themeScore')) : null;
        if (themeScore !== null && !isRating(themeScore)) {
            return fail(400, { message: 'Rate how well the team engaged with the theme from 1 to 5.', feedback });
        }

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
