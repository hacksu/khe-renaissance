import { describe, expect, test } from "bun:test";
import { roleAfterDiscordSignIn } from "./roles";

describe("role after signing in with Discord", () => {
	test("staff in the guild become staff", () => {
		for (const current of [null, "user", "judge", "staff"]) expect(roleAfterDiscordSignIn(current, "staff", false)).toBe("staff");
	});

	test("an invited judge stays a judge", () => {
		expect(roleAfterDiscordSignIn("judge", "not-staff", false)).toBe("judge");
	});

	test("staff who lost the guild role lose staff access unless they were invited", () => {
		expect(roleAfterDiscordSignIn("staff", "not-staff", false)).toBe("user");
		expect(roleAfterDiscordSignIn("staff", "not-staff", true)).toBe("staff");
	});

	test("a Discord outage changes nobody's role", () => {
		expect(roleAfterDiscordSignIn("staff", "unavailable", false)).toBe("staff");
		expect(roleAfterDiscordSignIn("judge", "unavailable", false)).toBe("judge");
		expect(roleAfterDiscordSignIn(null, "unavailable", false)).toBe("user");
	});
});
