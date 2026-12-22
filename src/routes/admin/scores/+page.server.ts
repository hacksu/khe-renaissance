import type { Actions, PageServerLoad } from './$types';
import { fail } from '@sveltejs/kit';
import { DEFAULT_FINALISTS, Final, Judging, JudgingInputError } from '$lib/server/judging';
import { bulkEmailRun, startBulkEmail } from '$lib/server/bulk-email';
import { feedbackEmails, sendFeedbackEmail } from '$lib/server/email';
import { auth } from '$lib/server/auth';
import { TRACK_FIT_MIN_RATINGS, TRACK_FIT_THRESHOLD, trackPrizeEligibility, waivedTrackFitCutoffs } from 'judging-core/criteria';
import { overallPodium, sameScore } from 'judging-core/ranking';

export const load: PageServerLoad = async () => {
    const [{ results, optionalCriteria, theme, rankingSettled }, final] = await Promise.all([
        Judging.getAllProjectScores(),
        Final.staffView()
    ]);

    let podium: ReturnType<typeof overallPodium> & { provisional: boolean };
    if (final.started) {
        podium = final.ballots === 0
            ? { onPodium: [], undecided: [], provisional: true }
            : { ...overallPodium(final.standings), provisional: final.votingOpen };
    } else {
        const ranked = Object.values(results).flat().filter((p) => p.coreScore !== null).sort((a, b) => b.coreScore! - a.coreScore!);
        const rows = ranked.map((p) => ({ projectId: p.id, rank: ranked.findIndex((other) => sameScore(other.coreScore!, p.coreScore!)) + 1 }));
        podium = { ...overallPodium(rows), provisional: false };
    }

    const waivedTracks = waivedTrackFitCutoffs(Object.values(results).flat(), new Set(podium.onPodium.map((row) => row.projectId)));
    const applyTrackEligibility = <T extends { trackId: string | null; trackFitScore: number | null; trackFitCount: number }>(row: T) => {
        const trackFitCutoffWaived = row.trackId !== null && waivedTracks.has(row.trackId);
        return {
            ...row,
            trackEligibility: trackPrizeEligibility(row.trackId, row.trackFitScore, row.trackFitCount, trackFitCutoffWaived),
            trackFitCutoffWaived
        };
    };

    return {
        results: Object.fromEntries(Object.entries(results).map(([track, rows]) => [track, rows.map(applyTrackEligibility)])),
        optionalCriteria,
        theme: theme.map(applyTrackEligibility),
        rankingSettled,
        final,
        podium,
        feedbackRun: bulkEmailRun('feedback'),
        defaultFinalists: DEFAULT_FINALISTS,
        trackFitThreshold: TRACK_FIT_THRESHOLD,
        trackFitMinRatings: TRACK_FIT_MIN_RATINGS
    };
};

const requireStaff = async (request: Request) => {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return fail(401, { message: 'Please sign in again.' });
    if (session.user.role !== 'staff') return fail(403, { message: 'Only staff can run the final.' });
    return null;
};

const runFinalAction = async (work: () => Promise<unknown>) => {
    try {
        await work();
    } catch (e) {
        if (e instanceof JudgingInputError) return fail(400, { message: e.message });
        console.error(e);
        return fail(500, { message: 'Failed to update the final.' });
    }
};

export const actions: Actions = {
    clearAll: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return fail(401, { message: 'Please sign in again.' });
        if (session.user.role !== 'staff') return fail(403, { message: 'Only staff can clear judging data.' });
        try {
            await Judging.clearAllScores();
        } catch (e) {
            return fail(500, { message: "Failed to clear scores" });
        }
    },
    sendFeedback: async () => {
        if (!startBulkEmail('feedback', await feedbackEmails(), sendFeedbackEmail)) {
            return fail(409, { message: 'Feedback emails are already being sent.' });
        }
    },
    discardComparison: async ({ request }) => {
        const comparisonId = (await request.formData()).get('comparisonId');
        if (typeof comparisonId !== 'string' || !comparisonId) return fail(400, { message: 'Missing comparison.' });
        if (!await Judging.discardComparison(comparisonId)) return fail(409, { message: 'That comparison was already submitted or removed.' });
    },
    closeRoundOne: async ({ request }) => {
        const denied = await requireStaff(request);
        if (denied) return denied;
        return runFinalAction(() => Final.closeRoundOne());
    },
    startFinal: async ({ request }) => {
        const denied = await requireStaff(request);
        if (denied) return denied;
        const size = Number((await request.formData()).get('size'));
        return runFinalAction(() => Final.start(size));
    },
    openVoting: async ({ request }) => {
        const denied = await requireStaff(request);
        if (denied) return denied;
        return runFinalAction(() => Final.setVoting(true));
    },
    closeVoting: async ({ request }) => {
        const denied = await requireStaff(request);
        if (denied) return denied;
        return runFinalAction(() => Final.setVoting(false));
    },
    resolveTie: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return fail(401, { message: 'Please sign in again.' });
        if (session.user.role !== 'staff') return fail(403, { message: 'Only staff can resolve final ties.' });
        const form = await request.formData();
        const projectIds = form.getAll('projectId');
        const reason = form.get('reason');
        if (!projectIds.every((id): id is string => typeof id === 'string') || typeof reason !== 'string') {
            return fail(400, { message: 'Choose the tied teams in order and enter a reason.' });
        }
        return runFinalAction(() => Final.resolveTie(projectIds, reason, session.user.id));
    },
    cancelFinal: async ({ request }) => {
        const denied = await requireStaff(request);
        if (denied) return denied;
        return runFinalAction(() => Final.cancel());
    }
};
