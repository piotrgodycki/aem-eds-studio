import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("the pairing screen", () => {
	let api: typeof import("../src/web/api.js").api;
	let shown: boolean;

	beforeEach(async () => {
		// api.ts reads window as it loads, so it is imported once there is one.
		const page = new EventTarget();
		vi.stubGlobal("window", page);
		const web = await import("../src/web/api.js");
		api = web.api;
		shown = false;
		page.addEventListener(web.UNPAIRED, () => {
			shown = true;
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	const answer401 = (body: object) =>
		vi.stubGlobal("fetch", async () => Response.json(body, { status: 401 }));

	it("shows on a device that isn't paired", async () => {
		answer401({ error: "Pair this device with the studio first.", unpaired: true });
		await expect(api.projects()).rejects.toThrow("Pair this device");
		expect(shown).toBe(true);
	});

	it("stays away when only GitHub isn't connected", async () => {
		answer401({ error: "Connect GitHub in Settings to see the board.", connect: true });
		await expect(api.board("p1")).rejects.toMatchObject({ connect: true });
		expect(shown).toBe(false);
	});
});
