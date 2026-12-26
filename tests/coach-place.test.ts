import { describe, expect, it } from "vitest";
import { GAP, placeNote, scrollToShow, visiblePart } from "../src/web/coachPlace.js";

const win = { width: 1280, height: 800 };
const note = { width: 320, height: 200 };
const view = { top: 140, left: 0, width: 1280, height: 660 };

/** True when all of the note is inside the window. */
function inside(place: { top: number; left: number }, w = win, n = note): boolean {
	return (
		place.top >= 0 &&
		place.left >= 0 &&
		place.top + n.height <= w.height &&
		place.left + n.width <= w.width
	);
}

describe("a tour's note", () => {
	it("goes under a part that leaves room below", () => {
		const part = { top: 200, left: 284, width: 960, height: 60 };
		expect(placeNote(part, note, win)).toEqual({ top: 260 + GAP, left: 284 });
	});

	it("goes above a part at the foot of the window", () => {
		const part = { top: 650, left: 284, width: 480, height: 80 };
		expect(placeNote(part, note, win)).toEqual({ top: 650 - GAP - 200, left: 284 });
	});

	it("stays in the window over a part longer than the window", () => {
		const part = { top: 197, left: 284, width: 960, height: 603 };
		const place = placeNote(part, note, win);
		expect(inside(place)).toBe(true);
		expect(place.top).toBe(800 - 200 - GAP);
	});

	it("goes beside a link of the side menu, and stays in the window by a low one", () => {
		const link = { top: 760, left: 6, width: 235, height: 44 };
		const place = placeNote(link, note, win, true);
		expect(place.left).toBe(6 + 235 + GAP);
		expect(inside(place)).toBe(true);
	});

	it("goes under a link when there is no room beside it", () => {
		const phone = { width: 390, height: 780 };
		const link = { top: 100, left: 12, width: 300, height: 44 };
		const place = placeNote(link, note, phone, true);
		expect(place.top).toBe(144 + GAP);
		expect(inside(place, phone)).toBe(true);
	});

	it("sits at the window's foot, in the middle, with no part on screen", () => {
		expect(placeNote(null, note, win)).toEqual({ top: 800 - 200 - GAP, left: 480 });
	});

	it("keeps its top in a window lower than itself", () => {
		expect(placeNote(null, note, { width: 390, height: 150 }).top).toBe(GAP);
	});
});

describe("the part a tour's note points at", () => {
	it("is ringed only where it shows", () => {
		const part = { top: 100, left: 284, width: 960, height: 1200 };
		expect(visiblePart(part, view)).toEqual({ top: 140, left: 284, width: 960, height: 660 });
	});

	it("has no ring when none of it shows", () => {
		expect(visiblePart({ top: 900, left: 284, width: 960, height: 80 }, view)).toBeNull();
		expect(visiblePart({ top: 20, left: 284, width: 960, height: 80 }, view)).toBeNull();
	});

	it("leaves the page still when it shows in full", () => {
		expect(scrollToShow({ top: 300, left: 284, width: 960, height: 80 }, view)).toBe(0);
	});

	it("scrolls to the middle when it is cut off", () => {
		const below = { top: 1400, left: 284, width: 480, height: 80 };
		expect(scrollToShow(below, view)).toBe(1440 - 470);
		const underTheBar = { top: 100, left: 284, width: 480, height: 80 };
		expect(scrollToShow(underTheBar, view)).toBe(140 - 470);
	});

	it("shows the top of a part longer than the view", () => {
		const long = { top: 197, left: 284, width: 960, height: 1205 };
		expect(scrollToShow(long, view)).toBe(0);
		expect(scrollToShow({ ...long, top: -400 }, view)).toBe(-400 - 140 - GAP);
		expect(scrollToShow({ ...long, top: 700 }, view)).toBe(700 - 140 - GAP);
	});
});
