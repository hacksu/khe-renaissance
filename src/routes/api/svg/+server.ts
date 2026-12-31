import { prisma } from "$lib/server/prisma";
import type { RequestHandler } from "./$types";

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 5_000;

const isPublishedImage = async (imageUrl: string) => {
    const [sponsor, prize] = await Promise.all([
        prisma.sponsor.findFirst({ where: { imageUrl }, select: { id: true } }),
        prisma.prize.findFirst({ where: { imageUrl }, select: { id: true } })
    ]);
    return sponsor !== null || prize !== null;
};

export const GET: RequestHandler = async ({ url }) => {
    const target = url.searchParams.get("url") ?? "";
    if (!target.startsWith("https://") || !await isPublishedImage(target)) {
        return new Response("Not a sponsor or prize image", { status: 404 });
    }

    try {
        const response = await fetch(target, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!response.ok) return new Response("Upstream error", { status: 502 });
        const body = await response.arrayBuffer();
        if (body.byteLength > MAX_BYTES) return new Response("Image is too large", { status: 502 });
        return new Response(body, {
            headers: {
                "Content-Type": "image/svg+xml",
                "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "public, max-age=86400"
            }
        });
    } catch {
        return new Response("Failed to fetch", { status: 502 });
    }
};
