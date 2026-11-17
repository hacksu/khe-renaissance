import { prisma } from './prisma';

export const SETTING_KEYS = {
    TIME_PER_TABLE: 'timePerTable',
    DISCORD_INVITE: 'discordInvite',
    JUDGING_ENDS_AT: 'judgingEndsAt',
    FINAL_VOTING_OPEN: 'finalVotingOpen',
    ROUND_ONE_CLOSED: 'roundOneClosed',
    TRACK_MAX_WAIT: 'trackMaxWait'
} as const;

const getIntSetting = async (key: string) => {
    const row = await prisma.setting.findUnique({ where: { key } });
    if (row === null) return null;
    const n = parseInt(row.value);
    return isNaN(n) ? null : n;
};

export const Settings = {
    get: async (key: string) => {
        const row = await prisma.setting.findUnique({ where: { key } });
        return row?.value ?? null;
    },

    set: async (key: string, value: string) => {
        await prisma.setting.upsert({
            where: { key },
            update: { value },
            create: { key, value }
        });
    },

    getTimePerTable: () => getIntSetting(SETTING_KEYS.TIME_PER_TABLE),
    getDiscordInvite: async () => {
        const row = await prisma.setting.findUnique({ where: { key: SETTING_KEYS.DISCORD_INVITE } });
        return row?.value ?? null;
    }
};
