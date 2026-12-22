import { env } from "$env/dynamic/public";
import { auth } from "$lib/server/auth";
import { prisma } from "$lib/server/prisma";
import { Role } from "$lib/server/roles";
import { Utils } from "$lib/util";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const landingPage = (role: Role) => {
    if (role === Role.STAFF) return "/staff";
    const judgeApp = env.PUBLIC_JUDGE_APP_URL?.replace(/\/$/, "");
    if (!judgeApp) error(503, "PUBLIC_JUDGE_APP_URL is not set, so judges have nowhere to sign in.");
    return `${judgeApp}/judge`;
};

export const POST: RequestHandler = async ({ request }) => {
    const session = await auth.api.getSession({ headers: request.headers });
    if (session?.user.role !== Role.STAFF) error(403, "Only staff can send invitations.");

    const body: { email?: unknown; role?: unknown; name?: unknown } | null = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const role = body?.role;
    if (!Utils.isEmail(email)) error(400, "Enter a valid email address.");
    if (role !== Role.JUDGE && role !== Role.STAFF) error(400, "Choose a judge or staff invitation.");
    const callbackURL = landingPage(role);

    const existing = await prisma.user.findUnique({ where: { email }, select: { name: true, role: true } });
    if (role === Role.JUDGE && existing?.role === Role.STAFF) {
        error(409, `${email} is staff. Remove them from staff before inviting them to judge.`);
    }

    await prisma.invite.upsert({
        where: { email_role: { email, role } },
        update: { createdAt: new Date() },
        create: { email, role }
    });

    try {
        await auth.api.signInMagicLink({
            headers: request.headers,
            body: {
                email,
                callbackURL,
                name: existing?.name || (typeof body?.name === "string" && body.name) || email.split("@")[0]
            }
        });
    } catch (e) {
        console.error("Failed to send invitation email", e);
        error(502, `The email to ${email} could not be sent. Check the Gmail settings, then resend the link.`);
    }

    return json({ success: true });
};
