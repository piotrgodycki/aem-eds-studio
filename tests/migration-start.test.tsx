import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MigrationStart, noScanNote } from "../src/web/MigrationStart.js";

const html = (props: Parameters<typeof MigrationStart>[0]) =>
	renderToStaticMarkup(<MigrationStart {...props} />);
const act = { onAdd: () => {}, onRead: () => {} };

describe("the Migration screen before an AEM project is linked", () => {
	it("offers to link the project and says what the screen gives", () => {
		const out = html({ linked: 0, ...act });
		expect(out).toContain("Link the AEM project</button>");
		for (const kind of ["The agent ports it", "A standard block", "Nothing to build"])
			expect(out).toContain(kind);
		expect(out).toContain("An estimate in your own hours");
		// Nothing is linked, so nothing went wrong and there is nothing to read again.
		expect(out).not.toContain("warn-text");
		expect(out).not.toContain("Read again");
	});

	it("shows the picker in the buttons' place", () => {
		const out = html({ linked: 1, ...act, picker: <form id="picker" /> });
		expect(out).toContain('<form id="picker">');
		expect(out).not.toContain("<button");
	});

	it("offers no linking away from the studio's computer", () => {
		const out = html({ linked: 0 });
		expect(out).not.toContain("<button");
		expect(out).toContain("works on the studio&#x27;s computer");
	});

	it("says it is reading, in place of the buttons and the last reason", () => {
		const out = html({ linked: 1, reason: "No AEM project in /work/site.", reading: true, ...act });
		expect(out).toContain("Reading the AEM project…");
		expect(out).not.toContain("<button");
		expect(out).not.toContain("No AEM project in");
	});

	it("says why a linked repository gave nothing, and reads it again", () => {
		const reason = "No AEM project in /work/site: it has no jcr_root folder.";
		const out = html({ linked: 1, reason, ...act });
		expect(out).toContain(`<p class="warn-text small">${reason}</p>`);
		expect(out).toContain("Read again</button>");
	});

	it("shows a read that failed as an error, not as a scan's answer, and offers to read again", () => {
		for (const linked of [0, 1, 3]) {
			const out = html({
				linked,
				error: "The studio is offline.",
				reason: "No AEM project.",
				...act,
			});
			expect(out).toContain('<p class="error small">The studio is offline.</p>');
			expect(out).not.toContain("warn-text");
			expect(out).toContain("Read again</button>");
		}
	});

	it("names one repository's own reason, and for several only that none fits", () => {
		expect(noScanNote(1)).toBe("The linked repository is not an AEM project.");
		expect(noScanNote(1, "Its copy could not be read.")).toBe("Its copy could not be read.");
		expect(noScanNote(3, "No AEM project in /work/last.")).toBe(
			"None of the 3 linked repositories is an AEM project.",
		);
	});
});
