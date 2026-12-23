import { describe, expect, test } from "bun:test";
import { DateTime } from "luxon";
import { calendarEvents, calendarLinks, toICalendar, type ScheduleItem } from "./calendar";

let next = 0;
const item = (day: string, time: string, event = "Event", type = "event"): ScheduleItem => ({ id: `e${next++}`, day, time, event, type });
const starts = (...items: ScheduleItem[]) => calendarEvents(items).events.map(({ start }) => start.toFormat("yyyy-MM-dd HH:mm"));

describe("schedule times", () => {
    test("land on the event weekend in Kent local time", () => {
        const [event] = calendarEvents([item("Saturday", "10:00 AM")]).events;
        expect(event.start.toUTC().toISO()).toBe("2027-03-06T15:00:00.000Z");
        expect(event.end.diff(event.start).as("minutes")).toBe(60);
    });

    test("small hours listed after the evening belong to the next morning", () => {
        expect(starts(item("Saturday", "10:00 PM"), item("Saturday", "12:00 AM"), item("Saturday", "12:00 AM"), item("Saturday", "1:00 AM"), item("Saturday", "3:00 AM"))).toEqual([
            "2027-03-06 22:00", "2027-03-07 00:00", "2027-03-07 00:00", "2027-03-07 01:00", "2027-03-07 03:00"
        ]);
    });

    test("small hours that open a day stay on that day", () => {
        expect(starts(item("Sunday", "12:00 AM"), item("Sunday", "9:30 AM"))).toEqual(["2027-03-07 00:00", "2027-03-07 09:30"]);
    });

    test("noon, midnight and other ways staff type a time", () => {
        expect(starts(item("Sunday", "12:00 PM"), item("sun", "1pm"), item("Sunday, March 7", "14:30"), item("SUNDAY", "3 p.m."))).toEqual([
            "2027-03-07 12:00", "2027-03-07 13:00", "2027-03-07 14:30", "2027-03-07 15:00"
        ]);
    });

    test("a typed range sets the end, including past midnight", () => {
        const { events } = calendarEvents([item("Saturday", "2:00 - 3:30 PM"), item("Saturday", "11:00 AM - 1:00 PM"), item("Saturday", "11 PM to 1 AM")]);
        expect(events.map(({ start, end }) => [start.toFormat("HH:mm"), end.diff(start).as("minutes")])).toEqual([["14:00", 90], ["11:00", 120], ["23:00", 120]]);
    });

    test("anything unreadable is reported instead of guessed", () => {
        const bad = [item("Saturday", "TBD"), item("Someday", "10:00 AM"), item("Saturday", "25:00"), item("Saturday", "13:00 PM"), item("Saturday", "10:75 AM"), item("Saturday", "10"), item("", "")];
        expect(calendarEvents(bad)).toEqual({ events: [], unreadable: bad });
    });
});

describe("iCalendar file", () => {
    const now = DateTime.fromISO("2027-01-01T00:00:00Z");
    const unfold = (ics: string) => ics.replace(/\r\n /g, "");

    test("escapes text and keeps every line within 75 bytes", () => {
        const title = "Workshop; Flask, MongoDB \\ Q&A\nwith 🦖 " + "très long ".repeat(12);
        const ics = toICalendar([item("Saturday", "8:00 PM", title, "workshop")], "https://khe.io", now);
        for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
        expect(ics.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
        expect(unfold(ics)).toContain("SUMMARY:Workshop\\; Flask\\, MongoDB \\\\ Q&A\\nwith 🦖 très long");
    });

    test("is valid with no events", () => {
        const ics = toICalendar([], "https://khe.io", now);
        expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
        expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
        expect(ics).not.toContain("VEVENT");
    });

    test("keeps the same UID when an event moves so subscribers see an update", () => {
        const event = item("Saturday", "1:00 PM", "Lunch", "meal");
        const uid = (ics: string) => /UID:(.*)/.exec(ics)?.[1];
        expect(uid(toICalendar([event], "https://khe.io", now))).toBe(uid(toICalendar([{ ...event, time: "2:00 PM" }], "https://khe.io", now)));
    });

    test("subscription links point at the feed", () => {
        expect(calendarLinks("https://khe.io").subscribe).toBe("webcal://khe.io/schedule.ics");
        expect(calendarLinks("https://khe.io").google).toBe("https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fkhe.io%2Fschedule.ics");
    });
});
