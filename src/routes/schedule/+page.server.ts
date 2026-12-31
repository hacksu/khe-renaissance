import { calendarLinks } from '$lib/calendar';
import { prisma } from '$lib/server/prisma';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
    const events = await prisma.scheduleEvent.findMany({ orderBy: { order: 'asc' } });
    return { events, calendar: calendarLinks(url.origin) };
};
