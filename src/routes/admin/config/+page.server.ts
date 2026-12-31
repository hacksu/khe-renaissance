import { prisma } from "$lib/server/prisma";
import type { Actions, PageServerLoad } from "./$types";
import { fail } from "@sveltejs/kit";
import { Prisma } from "@prisma/client";
import { Settings, SETTING_KEYS } from "$lib/server/settings";
import { QUALITY_SLUGS, TRACK_FIT_THRESHOLD } from 'judging-core/criteria';

export const load: PageServerLoad = async () => {
    const [tracks, criteria] = await Promise.all([
        prisma.track.findMany({ orderBy: { name: 'asc' } }),
        prisma.judgingCriterion.findMany({
            where: { OR: [{ slug: { in: QUALITY_SLUGS } }, { optional: true }] },
            orderBy: { order: 'asc' }
        })
    ]);

    const [timePerTable, discordInvite, judgingEndsAt, trackMaxWait] = await Promise.all([
        Settings.getTimePerTable(),
        Settings.getDiscordInvite(),
        Settings.get(SETTING_KEYS.JUDGING_ENDS_AT),
        Settings.get(SETTING_KEYS.TRACK_MAX_WAIT),
    ]);

    return {
        tracks,
        criteria: criteria.map((criterion) => ({ ...criterion, isCore: QUALITY_SLUGS.includes(criterion.slug) })),
        timePerTable, discordInvite, judgingEndsAt, trackMaxWait, trackFitThreshold: TRACK_FIT_THRESHOLD
    };
};

const text = (form: FormData, key: string) => {
    const value = form.get(key);
    return typeof value === 'string' ? value.trim() : '';
};

const isDuplicate = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

const readOrder = (form: FormData) => {
    const order = Math.trunc(Number(text(form, 'order')));
    return Number.isSafeInteger(order) && Math.abs(order) < 1_000_000 ? order : 0;
};

const attempt = async (work: () => Promise<unknown>, problem: string, duplicate = problem) => {
    try {
        await work();
    } catch (e) {
        if (isDuplicate(e)) return fail(400, { error: duplicate });
        console.error(problem, e);
        return fail(500, { error: problem });
    }
};

const MAX_MINUTES = 24 * 60;

export const actions: Actions = {
    createTrack: async ({ request }) => {
        const form = await request.formData();
        const name = text(form, 'name');
        if (!name) return fail(400, { error: 'Enter a track name.' });
        return attempt(
            () => prisma.track.create({ data: { name, description: text(form, 'description') || null } }),
            'Failed to create the track.',
            `There is already a track named "${name}".`
        );
    },
    updateTrack: async ({ request }) => {
        const form = await request.formData();
        const id = text(form, 'id');
        const name = text(form, 'name');
        if (!id || !name) return fail(400, { error: 'Enter a track name.' });
        return attempt(
            () => prisma.$transaction([
                prisma.track.update({ where: { id }, data: { name, description: text(form, 'description') || null } }),
                prisma.project.updateMany({ where: { trackId: id }, data: { track: name } })
            ]),
            'Failed to update the track.',
            `There is already a track named "${name}".`
        );
    },
    deleteTrack: async ({ request }) => {
        const id = text(await request.formData(), 'id');
        return attempt(
            () => prisma.$transaction([
                prisma.project.updateMany({ where: { trackId: id }, data: { track: 'General', trackId: null } }),
                prisma.track.deleteMany({ where: { id } })
            ]),
            'Failed to delete the track.'
        );
    },
    createCriterion: async ({ request }) => {
        const form = await request.formData();
        const name = text(form, 'name');
        if (!name) return fail(400, { error: 'Enter a category name.' });
        const slug = name.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '') || crypto.randomUUID();
        return attempt(
            () => prisma.judgingCriterion.create({ data: { name, slug, order: readOrder(form), optional: true } }),
            'Failed to create the category.',
            `There is already a category named "${name}".`
        );
    },
    updateCriterion: async ({ request }) => {
        const form = await request.formData();
        const id = text(form, 'id');
        const name = text(form, 'name');
        if (!id || !name) return fail(400, { error: 'Enter a category name.' });
        const criterion = await prisma.judgingCriterion.findUnique({ where: { id } });
        if (!criterion || (!QUALITY_SLUGS.includes(criterion.slug) && !criterion.optional)) {
            return fail(400, { error: 'That category no longer exists.' });
        }
        return attempt(
            () => prisma.judgingCriterion.update({ where: { id }, data: { name, order: readOrder(form) } }),
            'Failed to update the category.'
        );
    },
    deleteCriterion: async ({ request }) => {
        const id = text(await request.formData(), 'id');
        const criterion = await prisma.judgingCriterion.findUnique({ where: { id } });
        if (!criterion) return;
        if (QUALITY_SLUGS.includes(criterion.slug)) return fail(400, { error: 'Quality criteria cannot be deleted.' });
        return attempt(() => prisma.judgingCriterion.deleteMany({ where: { id } }), 'Failed to delete the category.');
    },
    updateJudgingSettings: async ({ request }) => {
        const form = await request.formData();
        const settings: Record<string, string> = {
            [SETTING_KEYS.TIME_PER_TABLE]: text(form, 'timePerTable'),
            [SETTING_KEYS.TRACK_MAX_WAIT]: text(form, 'trackMaxWait'),
            [SETTING_KEYS.JUDGING_ENDS_AT]: text(form, 'judgingEndsAt'),
            [SETTING_KEYS.DISCORD_INVITE]: text(form, 'discordInvite')
        };
        for (const key of [SETTING_KEYS.TIME_PER_TABLE, SETTING_KEYS.TRACK_MAX_WAIT]) {
            if (settings[key] === '') continue;
            const minutes = Number(settings[key]);
            if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) {
                return fail(400, { error: `Enter whole minutes from 1 to ${MAX_MINUTES}, or leave the box blank. Nothing was saved.` });
            }
            settings[key] = String(minutes);
        }
        const endsAt = settings[SETTING_KEYS.JUDGING_ENDS_AT];
        if (endsAt) {
            const date = new Date(endsAt);
            if (Number.isNaN(date.getTime())) return fail(400, { error: 'Enter a valid judging end time. Nothing was saved.' });
            settings[SETTING_KEYS.JUDGING_ENDS_AT] = date.toISOString();
        }
        if (settings[SETTING_KEYS.DISCORD_INVITE] && !/^https:\/\/\S+$/.test(settings[SETTING_KEYS.DISCORD_INVITE])) {
            return fail(400, { error: 'The Discord invite must be a link that starts with https://. Nothing was saved.' });
        }
        const failure = await attempt(
            () => prisma.$transaction(Object.entries(settings).map(([key, value]) => value
                ? prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } })
                : prisma.setting.deleteMany({ where: { key } }))),
            'Failed to save the settings.'
        );
        return failure ?? { saved: true };
    }
};
