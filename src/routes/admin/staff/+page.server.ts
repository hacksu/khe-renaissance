import { auth } from "$lib/server/auth";
import { pendingInvites, removeRole, revokeInvite } from "$lib/server/invites";
import { prisma } from "$lib/server/prisma";
import { Role } from "$lib/server/roles";
import { fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => {
    const staffMembers = await prisma.user.findMany({
        where: { role: "staff" },
        select: { id: true, name: true, email: true, createdAt: true }
    });

    return { staffMembers, pendingInvites: await pendingInvites(Role.STAFF) };
};

export const actions: Actions = {
    removeStaff: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        const userId = (await request.formData()).get("userId");
        if (typeof userId !== "string" || !userId) return fail(400, { error: "Missing staff member" });
        if (userId === session?.user.id) return fail(400, { error: "You cannot remove yourself. Ask another staff member." });

        try {
            if (!await removeRole(userId, Role.STAFF)) return fail(400, { error: "This person is not staff" });
            return { success: true };
        } catch (e) {
            console.error(e);
            return fail(500, { error: "Failed to remove staff member" });
        }
    },
    revokeInvite: async ({ request }) => {
        const inviteId = (await request.formData()).get("inviteId");
        if (typeof inviteId !== "string" || !inviteId) return fail(400, { error: "Missing invitation" });

        try {
            await revokeInvite(inviteId, Role.STAFF);
            return { success: true };
        } catch (e) {
            console.error(e);
            return fail(500, { error: "Failed to revoke invite" });
        }
    }
};
