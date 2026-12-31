import { building } from "$app/environment";
import { auth } from "$lib/server/auth";
import { isStaffArea, staffAreaAccess } from "$lib/server/access";
import { error, redirect, type Handle } from "@sveltejs/kit";
import { svelteKitHandler } from "better-auth/svelte-kit";

export const handle: Handle = async ({ event, resolve }) => {
	if (!building && isStaffArea(event.route.id)) {
		const session = await auth.api.getSession({ headers: event.request.headers });
		const access = staffAreaAccess(event.route.id, session?.user ?? null);
		if (access === "sign-in") redirect(303, "/auth/login");
		if (access === "judge-app") redirect(303, "/judge");
		if (access === "deny") error(403, "This page is for Kent Hack Enough staff. Sign in with a staff account.");
	}
	return svelteKitHandler({ event, resolve, auth, building });
};
