import { env } from "$env/dynamic/private";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { createAuthMiddleware } from "better-auth/api";
import { magicLink } from "better-auth/plugins";
import type { SocialProvider } from "better-auth/social-providers";
import { sharedAuthOptions } from "judging-core/auth-options";
import { sendMagicLinkEmail } from "./email";
import { getRole } from "./external_roles";
import { prisma } from "./prisma";
import { LINK_LIFETIME_SECONDS, createLinkToken, linkTokenExpiry } from "./sign-in-links";

export const auth = betterAuth({
    ...sharedAuthOptions(env),
    database: prismaAdapter(prisma, {
        provider: "postgresql",
    }),
    disabledPaths: ["/sign-in/magic-link"],
    plugins: [
        magicLink({
            expiresIn: LINK_LIFETIME_SECONDS,
            generateToken: () => createLinkToken(),
            sendMagicLink: ({ email, url }) => sendMagicLinkEmail(email, url)
        })
    ],
    hooks: {
        after: createAuthMiddleware(async ctx => {
            const { path, request, params } = ctx;
            const newSession = ctx.context?.newSession;
            if (!request || !newSession) return;
            const { session, user } = newSession;

            if (path === "/magic-link/verify") {
                try {
                    const token = new URL(request.url).searchParams.get("token") ?? "";
                    const expiresAt = linkTokenExpiry(token);
                    if (expiresAt && expiresAt > new Date()) {
                        await ctx.context.internalAdapter.createVerificationValue({
                            identifier: token,
                            value: JSON.stringify({ email: user.email, name: user.name }),
                            expiresAt
                        });
                    }
                    const invite = await prisma.invite.findFirst({
                        where: { email: { equals: user.email, mode: "insensitive" } },
                        orderBy: { createdAt: "desc" }
                    });
                    if (invite) {
                        await prisma.user.update({
                            data: { role: invite.role },
                            where: { id: user.id }
                        });
                    }
                } catch (e) {
                    console.error(e);
                }
                return;
            }

            if (path !== "/callback/:id" || !params?.id) return;
            try {
                const role = await getRole(params.id as SocialProvider, session, user);
                await prisma.user.update({
                    data: { role },
                    where: { id: user.id }
                });
            } catch (e) {
                console.error(e);
            }
        })
    },
    socialProviders: {
        discord: {
            scope: ["guilds.members.read"],
            clientId: env.DISCORD_CLIENT_ID,
            clientSecret: env.DISCORD_CLIENT_SECRET,
        },
        github: {
            clientId: env.GITHUB_CLIENT_ID,
            clientSecret: env.GITHUB_CLIENT_SECRET,
        },
        google: {
            prompt: "select_account",
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
        },
    }
});
