import { prisma } from "$lib/server/prisma";
import type { Actions, PageServerLoad } from "./$types";
import { fail } from "@sveltejs/kit";
import { Settings, SETTING_KEYS } from "$lib/server/settings";
import { QUALITY_SLUGS, TRACK_FIT_THRESHOLD } from 'judging-core/criteria';

export const load: PageServerLoad = async () => {
    let tracks: any[] = [];
    let criteria: any[] = [];

    try {
        tracks = await prisma.track.findMany({ orderBy: { name: 'asc' } });
        criteria = (await prisma.judgingCriterion.findMany({
            where: { OR: [{ slug: { in: QUALITY_SLUGS } }, { optional: true }] },
            orderBy: { order: 'asc' }
        })).map((criterion) => ({ ...criterion, isCore: QUALITY_SLUGS.includes(criterion.slug) }));
    } catch (e) {
        console.error("Failed to load metadata", e);
    }

    const [timePerTable, discordInvite, judgingEndsAt, trackMaxWait] = await Promise.all([
        Settings.getTimePerTable(),
        Settings.getDiscordInvite(),
        Settings.get(SETTING_KEYS.JUDGING_ENDS_AT),
        Settings.get(SETTING_KEYS.TRACK_MAX_WAIT),
    ]);

    return { tracks, criteria, timePerTable, discordInvite, judgingEndsAt, trackMaxWait, trackFitThreshold: TRACK_FIT_THRESHOLD };
};

export const actions: Actions = {
    createTrack: async ({ request }) => {
        const form = await request.formData();
        const name = form.get("name") as string;
        const description = form.get("description") as string;

        if (!name) return fail(400, { missing: true });

        try {
            await prisma.track.create({
                data: { name, description }
            });
        } catch (e) {
            return fail(500, { error: "Failed to create track" });
        }
    },
    updateTrack: async ({ request }) => {
        const form = await request.formData();
        const id = form.get("id") as string;
        const name = form.get("name") as string;
        const description = form.get("description") as string;

        if (!id || !name) return fail(400, { missing: true });

        try {
            await prisma.track.update({
                where: { id },
                data: { name, description: description || null }
            });
        } catch (e) {
            return fail(500, { error: "Failed to update track" });
        }
    },
    deleteTrack: async ({ request }) => {
        const form = await request.formData();
        const id = form.get("id") as string;

        try {
            await prisma.track.delete({ where: { id } });
        } catch (e) {
            return fail(500, { error: "Failed to delete track" });
        }
    },
    createCriterion: async ({ request }) => {
        const form = await request.formData();
        const name = form.get("name") as string;
        const order = Number(form.get("order"));
        const slug = name.toLowerCase().replace(/ /g, '-').replace(/[^\w-]/g, '');

        if (!name) return fail(400, { missing: true });

        try {
            await prisma.judgingCriterion.create({
                data: { name, slug, order: order || 0, optional: true }
            });
        } catch (e) {
            return fail(500, { error: "Failed to create criterion" });
        }
    },
    updateCriterion: async ({ request }) => {
        const form = await request.formData();
        const id = form.get("id") as string;
        const name = form.get("name") as string;
        const order = Number(form.get("order"));

        if (!id || !name) return fail(400, { missing: true });

        const criterion = await prisma.judgingCriterion.findUnique({ where: { id } });
        if (!criterion || (!QUALITY_SLUGS.includes(criterion.slug) && !criterion.optional)) return fail(400);

        try {
            await prisma.judgingCriterion.update({
                where: { id },
                data: { name, order: order || 0 }
            });
        } catch (e) {
            return fail(500, { error: "Failed to update criterion" });
        }
    },
    deleteCriterion: async ({ request }) => {
        const form = await request.formData();
        const id = form.get("id") as string;
        const criterion = await prisma.judgingCriterion.findUnique({ where: { id } });
        if (!criterion || QUALITY_SLUGS.includes(criterion.slug)) return fail(400, { error: 'Quality criteria cannot be deleted.' });

        try {
            await prisma.judgingCriterion.delete({ where: { id } });
        } catch (e) {
            return fail(500, { error: "Failed to delete criterion" });
        }
    },
    updateJudgingSettings: async ({ request }) => {
        const form = await request.formData();

        const saveIntSetting = async (key: string, raw: string) => {
            if (raw === '' || raw === null) {
                await prisma.setting.deleteMany({ where: { key } });
            } else {
                const n = parseInt(raw);
                if (isNaN(n) || n < 1) return fail(400, { error: `Invalid value for ${key}` });
                await Settings.set(key, String(n));
            }
        };

        const discordInvite = (form.get("discordInvite") as string)?.trim();
        const judgingEndsAt = (form.get("judgingEndsAt") as string)?.trim();
        if (judgingEndsAt && isNaN(new Date(judgingEndsAt).getTime())) {
            return fail(400, { error: "Invalid judging end time" });
        }

        try {
            await saveIntSetting(SETTING_KEYS.TIME_PER_TABLE, form.get("timePerTable") as string);
            await saveIntSetting(SETTING_KEYS.TRACK_MAX_WAIT, form.get("trackMaxWait") as string);
            if (judgingEndsAt) {
                await Settings.set(SETTING_KEYS.JUDGING_ENDS_AT, new Date(judgingEndsAt).toISOString());
            } else {
                await prisma.setting.deleteMany({ where: { key: SETTING_KEYS.JUDGING_ENDS_AT } });
            }
            if (discordInvite) {
                await Settings.set(SETTING_KEYS.DISCORD_INVITE, discordInvite);
            } else {
                await prisma.setting.deleteMany({ where: { key: SETTING_KEYS.DISCORD_INVITE } });
            }
        } catch (e) {
            return fail(500, { error: "Failed to save settings" });
        }
    }
};
