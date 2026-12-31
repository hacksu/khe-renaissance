import { Role } from "./roles";

const STAFF_AREAS = /^\/(admin|staff)(\/|$)/;

export type Access = "allow" | "sign-in" | "judge-app" | "deny";

export const staffAreaAccess = (routeId: string | null, session: { role?: string | null } | null): Access => {
	if (!routeId || !STAFF_AREAS.test(routeId)) return "allow";
	if (!session) return "sign-in";
	if (session.role === Role.STAFF) return "allow";
	return session.role === Role.JUDGE ? "judge-app" : "deny";
};

export const isStaffArea = (routeId: string | null) => staffAreaAccess(routeId, null) !== "allow";
