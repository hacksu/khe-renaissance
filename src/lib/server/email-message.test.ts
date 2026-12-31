import { describe, expect, test } from "bun:test";
import { createEmailMessage, escapeHtml } from "./email-message";

const decodeParts = (message: string) =>
    [...message.matchAll(/Content-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+?)\r\n--/g)].map((match) => Buffer.from(match[1], "base64").toString());

describe("email messages", () => {
    test("keep emoji and accents intact through a 7-bit transport", () => {
        const text = `Judges loved "Zoë's 🦖 Tracker". ${"Great work! ".repeat(20)}`;
        const message = createEmailMessage("staff@khe.io", "hacker@example.com", "Résumé 🦖", text, `<p>${text}</p>`);
        expect(message).toMatch(/^[\x00-\x7f]*$/);
        expect(message.split("\r\n").every((line) => line.length <= 998)).toBe(true);
        expect(decodeParts(message)).toEqual([text, `<p>${text}</p>`]);
    });

    test("refuse recipients that would add headers or extra recipients", () => {
        for (const to of ["a@b.co\r\nBcc: all@example.com", "a@b.co\nX: y", "a@b.co, c@d.co", "a@b.co;c@d.co", "", "nobody"]) {
            expect(() => createEmailMessage("staff@khe.io", to, "Hi", "text", "html")).toThrow();
        }
    });

    test("escape markup typed by judges and teams", () => {
        expect(escapeHtml(`<img src=x onerror="alert('hi')"> & co`)).toBe("&lt;img src=x onerror=&quot;alert(&#39;hi&#39;)&quot;&gt; &amp; co");
    });
});
