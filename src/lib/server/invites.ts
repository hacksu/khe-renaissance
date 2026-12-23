import { prisma } from "./prisma";
import { Role } from "./roles";

export const pendingInvites = async (role: Role) => {
    const invites = await prisma.invite.findMany({ where: { role }, orderBy: { createdAt: "desc" } });
    if (invites.length === 0) return [];
    const accepted = await prisma.user.findMany({
        where: { role, email: { in: invites.map((invite) => invite.email.toLowerCase()) } },
        select: { email: true }
    });
    const joined = new Set(accepted.map((user) => user.email));
    return invites.filter((invite) => !joined.has(invite.email.toLowerCase()));
};

export const revokeInvite = (id: string, role: Role) => prisma.invite.deleteMany({ where: { id, role } });

export const removeRole = (userId: string, role: Role) =>
    prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true, role: true } });
        if (user?.role !== role) return false;
        await tx.user.update({ where: { id: userId }, data: { role: Role.USER } });
        await tx.invite.deleteMany({ where: { email: { equals: user.email, mode: "insensitive" } } });
        return true;
    });
