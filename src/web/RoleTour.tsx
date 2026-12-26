import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type Box, placeNote, scrollToShow, visiblePart } from "./coachPlace.js";
import { endTour, ROLE_TOURS, useRunningTour } from "./roleTours.js";
import { ROLES } from "./workRole.js";

/** How often the part is looked for again: it can load after the note, or move when a list above it loads. */
const LOOK_AGAIN_MS = 300;

const findPart = (target: string) => document.querySelector(`[data-tour="${target}"]`);

const windowSize = () => ({ width: window.innerWidth, height: window.innerHeight });

const rectOf = (el: Element): Box => {
	const r = el.getBoundingClientRect();
	return { top: r.top, left: r.left, width: r.width, height: r.height };
};

/**
 * The piece of the window a part can show in. The project's name and tabs stick
 * to the top of the page, so a part of the page shows only below them. A link of
 * the side menu has the whole height.
 */
function viewOf(inMenu: boolean): Box {
	const bar = inMenu ? null : document.querySelector(".project-top");
	const top = bar?.getBoundingClientRect().bottom ?? 0;
	return { top, left: 0, width: window.innerWidth, height: window.innerHeight - top };
}

/** Where the part is on screen, or null when none of it is (a phone hides the side menu). */
function boxOf(el: Element | null, inMenu: boolean): Box | null {
	if (!el) return null;
	const part = rectOf(el);
	return part.width === 0 ? null : visiblePart(part, viewOf(inMenu));
}

/** Scrolls a part that is cut off into view: the page for a part of the page, the side menu for one of its links. */
function bringIntoView(el: Element, inMenu: boolean): void {
	if (inMenu) el.scrollIntoView({ block: "nearest" });
	else window.scrollBy(0, scrollToShow(rectOf(el), viewOf(inMenu)));
}

const sameBox = (a: Box | null, b: Box | null) =>
	a === b ||
	(!!a &&
		!!b &&
		a.top === b.top &&
		a.left === b.left &&
		a.width === b.width &&
		a.height === b.height);

/**
 * The running tour: a note next to the part of the screen it is about, with a
 * ring around that part. The page stays usable under it.
 */
export function RoleTour() {
	const role = useRunningTour();
	const [i, setI] = useState(0);
	const [box, setBox] = useState<Box | null>(null);
	const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
	const [win, setWin] = useState(windowSize);
	const noteRef = useRef<HTMLDivElement>(null);
	const steps = role ? ROLE_TOURS[role] : [];
	const step = steps[i];

	// A new tour starts at its first note.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset when the role changes
	useEffect(() => setI(0), [role]);

	// The step's part is scrolled into the window once, when it is first found.
	// After that the ring follows it as the page scrolls or the window is resized.
	useLayoutEffect(() => {
		if (!step) return;
		const inMenu = step.target.startsWith("nav-");
		let brought = false;
		const read = () => {
			const el = findPart(step.target);
			if (el && !brought) {
				brought = true;
				bringIntoView(el, inMenu);
			}
			const next = boxOf(el, inMenu);
			setBox((was) => (sameBox(was, next) ? was : next));
			const size = windowSize();
			setWin((was) => (was.width === size.width && was.height === size.height ? was : size));
		};
		read();
		const t = setInterval(read, LOOK_AGAIN_MS);
		window.addEventListener("resize", read);
		// Scrolling does not bubble, so it is caught on its way down to the list that scrolls.
		window.addEventListener("scroll", read, true);
		return () => {
			clearInterval(t);
			window.removeEventListener("resize", read);
			window.removeEventListener("scroll", read, true);
		};
	}, [step]);

	// The note is placed by its real size, which changes with the step's text and the window's width.
	useLayoutEffect(() => {
		const el = noteRef.current;
		if (!el) return;
		const next = placeNote(
			box,
			{ width: el.offsetWidth, height: el.offsetHeight },
			win,
			step?.target.startsWith("nav-"),
		);
		setPlace((was) => (was?.top === next.top && was.left === next.left ? was : next));
	}, [box, step, win]);

	useEffect(() => {
		if (!role) return;
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && endTour();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [role]);

	if (!role || !step) return null;
	const name = ROLES.find(([r]) => r === role)?.[1];
	const last = i === steps.length - 1;
	return createPortal(
		<>
			{box && (
				<div
					className="coach-ring"
					style={{
						top: box.top - 4,
						left: box.left - 4,
						width: box.width + 8,
						height: box.height + 8,
					}}
				/>
			)}
			<div
				ref={noteRef}
				className="coach panel"
				role="dialog"
				aria-labelledby="coach-title"
				style={place ?? { visibility: "hidden" }}
			>
				<span className="eyebrow">
					{name} tour · {i + 1} of {steps.length}
				</span>
				<h3 id="coach-title">{step.title}</h3>
				<p>{step.body}</p>
				<div className="coach-foot">
					<button type="button" className="btn btn-ghost btn-sm" onClick={endTour}>
						{last ? "Close" : "Skip the tour"}
					</button>
					<div className="row">
						{i > 0 && (
							<button type="button" className="btn btn-outline btn-sm" onClick={() => setI(i - 1)}>
								Back
							</button>
						)}
						<button
							type="button"
							className="btn btn-accent btn-sm"
							onClick={() => (last ? endTour() : setI(i + 1))}
						>
							{last ? "Done" : "Next"}
						</button>
					</div>
				</div>
			</div>
		</>,
		document.body,
	);
}
