import { describe, expect, test } from "bun:test";
import { toCsv } from "./exportUtils";

describe("CSV export", () => {
    test("quotes commas, quotes and line breaks", () => {
        expect(toCsv([{ name: 'Ada "Countess" Lovelace', idea: "one,\ntwo", none: null }])).toBe('name,idea,none\n"Ada ""Countess"" Lovelace","one,\ntwo",');
    });

    test("stops spreadsheets running formulas typed by applicants", () => {
        const rows = toCsv([{ a: "=HYPERLINK(\"http://evil\")", b: "@SUM(A1)", c: "-2+3+cmd|' /C calc'!A0", d: "+cmd" }]).split("\n")[1];
        expect(rows).toBe(`"'=HYPERLINK(""http://evil"")",'@SUM(A1),'-2+3+cmd|' /C calc'!A0,'+cmd`);
    });

    test("leaves phone numbers and numbers alone", () => {
        expect(toCsv([{ phone: "+1 (330) 555-0100", age: -1 }])).toBe("phone,age\n+1 (330) 555-0100,-1");
    });

    test("is empty for no rows", () => {
        expect(toCsv([])).toBe("");
    });
});
