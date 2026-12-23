import { env } from '$env/dynamic/private';
import { auth } from '$lib/server/auth.js';
import { Role } from '$lib/server/external_roles';
import { error, redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

const MAIN_APP_URL = () => env.MAIN_APP_URL || 'https://khe.io';

export const load: LayoutServerLoad = async ({ request }) => {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) {
        throw redirect(303, `${MAIN_APP_URL()}/auth/login?judge`);
    }

    const role = session.user.role;

    if (role === Role.STAFF) {
        throw redirect(303, `${MAIN_APP_URL()}/admin/judges`);
    }

    if (role !== Role.JUDGE) {
        throw error(403, "This account is not a judge. Open the link in your judge invitation email, or ask staff for a new one.");
    }

    return { session };
}
