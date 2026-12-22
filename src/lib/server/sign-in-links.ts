import { randomBytes } from "node:crypto";

export const LINK_LIFETIME_SECONDS = 60 * 60 * 24;

export const createLinkToken = (now = Date.now()) =>
    `${randomBytes(24).toString("base64url")}.${(now + LINK_LIFETIME_SECONDS * 1000).toString(36)}`;

export const linkTokenExpiry = (token: string): Date | null => {
    const separator = token.lastIndexOf(".");
    const encoded = token.slice(separator + 1);
    if (separator < 1 || !/^[0-9a-z]+$/.test(encoded)) return null;
    const expiry = new Date(parseInt(encoded, 36));
    return Number.isNaN(expiry.getTime()) ? null : expiry;
};
