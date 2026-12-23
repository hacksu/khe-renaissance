import { DateTime } from "luxon";

const ZONE = "America/New_York";
const VENUE = "Crawford Hall, Kent State University, 100 Midway Dr., Kent, OH 44242";
const EVENT_WEEK: Record<string, string> = {
    thursday: "2027-03-04",
    friday: "2027-03-05",
    saturday: "2027-03-06",
    sunday: "2027-03-07",
    monday: "2027-03-08"
};
const DEFAULT_MINUTES: Record<string, number> = { milestone: 15, ceremony: 30 };
const EARLY_MORNING_ENDS = 6 * 60;

export type ScheduleItem = { id: string; day: string; time: string; event: string; type: string };
export type CalendarEvent = { id: string; title: string; start: DateTime; end: DateTime };

const parseDate = (day: string): string | null => {
    const lower = day.toLowerCase();
    return Object.entries(EVENT_WEEK).find(([name]) => lower.includes(name) || new RegExp(`\\b${name.slice(0, 3)}\\b`).test(lower))?.[1] ?? null;
};

const parseClock = (text: string, fallbackMeridiem?: string): { minutes: number; meridiem?: string } | null => {
    const match = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/i.exec(text.trim());
    if (!match) return null;
    const meridiem = match[3]?.toLowerCase().replaceAll(".", "") ?? fallbackMeridiem;
    let hour = Number(match[1]);
    const minute = Number(match[2] ?? 0);
    if (minute > 59 || (!meridiem && !match[2])) return null;
    if (meridiem) {
        if (hour < 1 || hour > 12) return null;
        hour = (hour % 12) + (meridiem === "pm" ? 12 : 0);
    }
    return hour > 23 ? null : { minutes: hour * 60 + minute, meridiem };
};

const parseTime = (time: string): { start: number; end: number | null } | null => {
    const [from, to, ...rest] = time.split(/\s*(?:-|–|—|\bto\b)\s*/i);
    if (rest.length > 0) return null;
    if (to === undefined) {
        const start = parseClock(from);
        return start && { start: start.minutes, end: null };
    }
    const end = parseClock(to);
    const start = parseClock(from, end?.meridiem);
    return start && end && { start: start.minutes, end: end.minutes };
};

export function calendarEvents(items: ScheduleItem[]): { events: CalendarEvent[]; unreadable: ScheduleItem[] } {
    const events: CalendarEvent[] = [];
    const unreadable: ScheduleItem[] = [];
    const latestByDay = new Map<string, number>();
    for (const item of items) {
        const date = parseDate(item.day);
        const time = parseTime(item.time);
        if (!date || !time) {
            unreadable.push(item);
            continue;
        }
        const latest = latestByDay.get(date) ?? -1;
        const afterMidnight = time.start < EARLY_MORNING_ENDS && time.start < latest;
        if (!afterMidnight) latestByDay.set(date, Math.max(latest, time.start));

        const at = (minutes: number) =>
            DateTime.fromISO(date, { zone: ZONE }).plus({ days: afterMidnight ? 1 : 0 }).set({ hour: Math.floor(minutes / 60), minute: minutes % 60 });
        const start = at(time.start);
        let end = time.end === null ? start.plus({ minutes: DEFAULT_MINUTES[item.type] ?? 60 }) : at(time.end);
        if (end <= start) end = end.plus({ days: 1 });
        events.push({ id: item.id, title: item.event, start, end });
    }
    return { events, unreadable };
}

const escapeText = (value: string) => value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/[,;]/g, "\\$&");

const fold = (line: string) => {
    const encoder = new TextEncoder();
    let folded = "";
    let width = 0;
    for (const character of line) {
        const size = encoder.encode(character).length;
        if (width + size > 75) {
            folded += "\r\n ";
            width = 1;
        }
        folded += character;
        width += size;
    }
    return folded;
};

const utc = (time: DateTime) => time.toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");

export function toICalendar(items: ScheduleItem[], siteUrl: string, now: DateTime = DateTime.utc()): string {
    const { events } = calendarEvents(items);
    return [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//HacKSU//Kent Hack Enough//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Kent Hack Enough 2027",
        `X-WR-TIMEZONE:${ZONE}`,
        "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
        "X-PUBLISHED-TTL:PT1H",
        ...events.flatMap(({ id, title, start, end }) => [
            "BEGIN:VEVENT",
            `UID:${id}@khe.io`,
            `DTSTAMP:${utc(now)}`,
            `DTSTART:${utc(start)}`,
            `DTEND:${utc(end)}`,
            `SUMMARY:${escapeText(title)}`,
            `LOCATION:${escapeText(VENUE)}`,
            `DESCRIPTION:${escapeText(`The schedule can change. Latest times: ${siteUrl}/schedule`)}`,
            `URL:${siteUrl}/schedule`,
            "END:VEVENT"
        ]),
        "END:VCALENDAR",
        ""
    ].map(fold).join("\r\n");
}

export const calendarLinks = (siteUrl: string) => {
    const feed = `${siteUrl}/schedule.ics`;
    const webcal = feed.replace(/^https?:/, "webcal:");
    return {
        download: "/schedule.ics",
        subscribe: webcal,
        google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`
    };
};
