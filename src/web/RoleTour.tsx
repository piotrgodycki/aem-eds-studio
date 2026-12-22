import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { endTour, ROLE_TOURS, useRunningTour } from "./roleTours.js";
import { ROLES } from "./workRole.js";

interface Box {
	top: number;
	left: number;
	width: number;
	height: number;
}

const NOTE_WIDTH = 320;
const GAP = 12;

/** Where the part a step points at is on screen, or null when it isn't shown (a phone hides the side menu). */
function boxOf(target: string): Box | null {
	const el = document.querySelector(`[data-tour="${target}"]`);
	const r = el?.getBoundingClientRect();
	if (!r || r.width === 0 || r.right <= 0 || r.top >= window.innerHeight) return null;
	return { top: r.top, left: r.left, width: r.width, height: r.height };
}

/** Room a note needs under its part before it goes above it instead. */
const NOTE_ROOM = 230;

/** Beside a part of the side menu, else under the part (above it near the window's foot), kept inside the window. */
function notePlace(box: Box): { top?: number; bottom?: number; left: number } {
	const inMenu = box.left + box.width < window.innerWidth / 3 && box.width < 300;
	const left = inMenu ? box.left + box.width + GAP : box.left;
	const fit = { left: Math.max(GAP, Math.min(left, window.innerWidth - NOTE_WIDTH - GAP)) };
	if (inMenu)
		return { ...fit, top: Math.max(GAP, Math.min(box.top, window.innerHeight - NOTE_ROOM)) };
	const below = box.top + box.height + GAP;
	return below + NOTE_ROOM > window.innerHeight && box.top > NOTE_ROOM
		? { ...fit, bottom: window.innerHeight - box.top + GAP }
		: { ...fit, top: below };
}

/**
 * The running tour: a note next to the part of the screen it is about, with a
 * ring around that part. The page stays usable under it.
 */
export function RoleTour() {
	const role = useRunningTour();
	const [i, setI] = useState(0);
	const [box, setBox] = useState<Box | null>(null);
	const steps = role ? ROLE_TOURS[role] : [];
	const step = steps[i];

	// A new tour starts at its first note.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset when the role changes
	useEffect(() => setI(0), [role]);

	// The part can load after the note, move when the window is resized, or scroll.
	useLayoutEffect(() => {
		if (!step) return;
		const read = () => setBox(boxOf(step.target));
		read();
		const t = setInterval(read, 300);
		window.addEventListener("resize", read);
		return () => {
			clearInterval(t);
			window.removeEventListener("resize", read);
		};
	}, [step]);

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
				className={`coach panel${box ? "" : " coach-loose"}`}
				role="dialog"
				aria-labelledby="coach-title"
				style={box ? notePlace(box) : undefined}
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
