export enum Role {
	USER = "user",
	STAFF = "staff",
	JUDGE = "judge"
}

export type DiscordMembership = "unavailable" | "staff" | "not-staff";

export const roleAfterDiscordSignIn = (
	current: string | null | undefined,
	membership: DiscordMembership,
	invitedAsStaff: boolean
): string => {
	if (membership === "staff") return Role.STAFF;
	if (membership === "not-staff" && current === Role.STAFF && !invitedAsStaff) return Role.USER;
	return current ?? Role.USER;
};
