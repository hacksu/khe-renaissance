import { toICalendar } from "$lib/calendar";
import { prisma } from "$lib/server/prisma";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ url }) => {
    const events = await prisma.scheduleEvent.findMany({ orderBy: { order: "asc" } });
    return new Response(toICalendar(events, url.origin), {
        headers: {
            "Content-Type": "text/calendar; charset=utf-8",
            "Content-Disposition": 'attachment; filename="kent-hack-enough-2027.ics"',
            "Cache-Control": "public, max-age=300"
        }
    });
};
