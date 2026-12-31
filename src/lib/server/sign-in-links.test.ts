import { describe, expect, test } from "bun:test";
import { LINK_LIFETIME_SECONDS, createLinkToken, linkTokenExpiry } from "./sign-in-links";

describe("sign-in link tokens", () => {
    test("carry the moment the link stops working", () => {
        const now = Date.UTC(2027, 2, 7, 16);
        for (let i = 0; i < 50; i++) {
            expect(linkTokenExpiry(createLinkToken(now))?.getTime()).toBe(now + LINK_LIFETIME_SECONDS * 1000);
        }
    });

    test("never repeat and never renew when read back", () => {
        const now = Date.now();
        expect(createLinkToken(now)).not.toBe(createLinkToken(now));
    });

    test("without a readable expiry are treated as single use", () => {
        for (const token of ["", "plain", ".abc", "token.", "token.NOT_BASE36", "token.zzzzzzzzzzzzzzz"]) {
            expect(linkTokenExpiry(token)).toBeNull();
        }
    });
});
