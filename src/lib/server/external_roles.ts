import type { SocialProvider } from "better-auth/social-providers";
import { auth } from "./auth";
import { prisma } from "./prisma";
import { Role, roleAfterDiscordSignIn, type DiscordMembership } from "./roles";

const DISCORD_GUILD_ID = "632634799303032852";
const DISCORD_ROLES = ["1239730741882130542", "634455003834089513", "1362900867186950274"];

const discordMembership = async (userId: string): Promise<DiscordMembership> => {
    const account = await prisma.account.findFirst({
        where: { userId, providerId: "discord" },
        select: { id: true }
    });
    if (!account) return "unavailable";

    const tokens = await auth.api.getAccessToken({
        body: { accountId: account.id, userId }
    });
    const response = await fetch(`https://discord.com/api/users/@me/guilds/${DISCORD_GUILD_ID}/member`, {
        headers: { "Authorization": `Bearer ${tokens.accessToken}` },
    }).catch(() => null);
    if (response?.status === 404) return "not-staff";

    const member: { roles?: string[] } | null = response?.ok ? await response.json().catch(() => null) : null;
    if (!member) return "unavailable";
    return (member.roles ?? []).some((role) => DISCORD_ROLES.includes(role)) ? "staff" : "not-staff";
};

export const getRole = async (
    provider: SocialProvider,
    session: { userId: string },
    user: { email: string; role?: string | null }
): Promise<string> => {
    if (provider !== "discord") return user.role ?? Role.USER;
    const [membership, staffInvite] = await Promise.all([
        discordMembership(session.userId),
        prisma.invite.findFirst({ where: { email: { equals: user.email, mode: "insensitive" }, role: Role.STAFF }, select: { id: true } })
    ]);
    return roleAfterDiscordSignIn(user.role, membership, staffInvite !== null);
};
