/** A rectangle on the screen, in the window's own pixels. */
export interface Box {
	top: number;
	left: number;
	width: number;
	height: number;
}

interface Size {
	width: number;
	height: number;
}

/** The space between a tour's note and its part, and between the note and the window's edge. */
export const GAP = 12;

const within = (value: number, max: number) => Math.max(GAP, Math.min(value, max));

/** The piece of a part that shows inside a view (the window, or what a sticky bar leaves of it), or null when none does. */
export function visiblePart(part: Box, view: Box): Box | null {
	const top = Math.max(part.top, view.top);
	const left = Math.max(part.left, view.left);
	const bottom = Math.min(part.top + part.height, view.top + view.height);
	const right = Math.min(part.left + part.width, view.left + view.width);
	if (bottom <= top || right <= left) return null;
	return { top, left, width: right - left, height: bottom - top };
}

/**
 * How far the page scrolls down (up when negative) to show a part in a view.
 * A part that fits goes to the middle. A longer one shows its top. Zero when
 * the part already shows well enough, so the page never moves for nothing.
 */
export function scrollToShow(part: Box, view: Box): number {
	const fits = part.height + 2 * GAP <= view.height;
	if (!fits) {
		const startsInUpperHalf = part.top >= view.top && part.top <= view.top + view.height / 2;
		return startsInUpperHalf ? 0 : part.top - view.top - GAP;
	}
	const cutOff = part.top < view.top || part.top + part.height > view.top + view.height;
	return cutOff ? part.top + part.height / 2 - (view.top + view.height / 2) : 0;
}

/**
 * Where a tour's note goes so that all of it stays inside the window: beside a
 * part of the side menu, else under the part, else above it. A part that leaves
 * no room either way (a long list) gets the note over its foot. With no part on
 * screen the note sits at the window's foot, in the middle.
 */
export function placeNote(
	part: Box | null,
	note: Size,
	win: Size,
	beside = false,
): { top: number; left: number } {
	const lowest = win.height - note.height - GAP;
	const rightmost = win.width - note.width - GAP;
	if (!part)
		return { top: within(lowest, lowest), left: within((win.width - note.width) / 2, rightmost) };
	const right = part.left + part.width + GAP;
	if (beside && right <= rightmost) return { top: within(part.top, lowest), left: right };
	const below = part.top + part.height + GAP;
	const above = part.top - GAP - note.height;
	const top = below <= lowest ? below : above >= GAP ? above : within(lowest, lowest);
	return { top, left: within(part.left, rightmost) };
}
