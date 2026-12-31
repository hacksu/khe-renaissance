import { describe, expect, test } from "bun:test";
import { isStaffArea, staffAreaAccess } from "./access";

describe("staff area access", () => {
	test("covers every admin and staff route, including endpoints", () => {
		for (const id of ["/admin", "/admin/config", "/staff", "/staff/teams", "/staff/export", "/staff/resume/[id]"]) {
			expect(staffAreaAccess(id, null)).toBe("sign-in");
			expect(staffAreaAccess(id, { role: "user" })).toBe("deny");
			expect(staffAreaAccess(id, { role: null })).toBe("deny");
			expect(staffAreaAccess(id, { role: "judge" })).toBe("judge-app");
			expect(staffAreaAccess(id, { role: "staff" })).toBe("allow");
		}
	});

	test("leaves public routes and lookalike names open", () => {
		for (const id of ["/", "/schedule", "/profile", "/judge/[...path]", "/staffing", "/administrivia", null]) {
			expect(isStaffArea(id)).toBe(false);
			expect(staffAreaAccess(id, null)).toBe("allow");
		}
	});
});
