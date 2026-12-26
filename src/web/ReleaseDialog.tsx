import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ReleasePage, ReleasePull } from "./api.js";
import { Icon } from "./Icon.js";
import { ReleaseSteps } from "./ReleaseSteps.js";
import { firstNotes, pageNote, releaseSize } from "./releaseList.js";

/** The last look before a release: what happens in which order, and the notes. */
export function ReleaseDialog(props: {
	pulls: ReleasePull[];
	pages: ReleasePage[];
	/** Rejects with the reason when the release can't start. */
	onRelease: (notes: string) => Promise<void>;
	onClose: () => void;
}) {
	const { pulls, pages, onClose } = props;
	const [notes, setNotes] = useState(() => firstNotes(pulls, pages));
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	const picked = pulls.map((p) => p.number);
	const steps = [
		{
			title: "Measure the live site",
			detail: "To compare with after the release. It takes a minute or two",
		},
		...pulls.map((p) => ({
			title: `Merge #${p.number}: ${p.title}`,
			detail: "The code goes live moments after the merge",
		})),
		...pages.map((p) => ({
			title: `Publish ${p.path}`,
			detail: pageNote(p, picked) ?? undefined,
		})),
		{
			title: "Check the live site",
			detail: "The pages open, the blocks load, and how fast they show on a phone",
		},
	];
	return createPortal(
		<div className="dialog-backdrop">
			<dialog
				open
				className="dialog panel release-dialog"
				aria-modal="true"
				aria-labelledby="release-title"
			>
				<h2 id="release-title">Release {releaseSize(pulls.length, pages.length)}?</h2>
				<p className="muted">
					It goes live in this order. If a step fails, the release stops there and shows what is
					already live.
				</p>
				<ReleaseSteps steps={steps.map((s) => ({ ...s, status: "waiting" }))} />
				<label className="field">
					<span>Release notes</span>
					<textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
				</label>
				{error && <p className="error small">{error}</p>}
				<div className="row">
					<button type="button" className="btn btn-ghost push-right" onClick={onClose}>
						Cancel
					</button>
					<button
						type="button"
						className="btn btn-accent"
						disabled={busy}
						onClick={async () => {
							setBusy(true);
							setError("");
							try {
								await props.onRelease(notes);
							} catch (e) {
								setError((e as Error).message);
								setBusy(false);
							}
						}}
					>
						<Icon name="rocket" /> {busy ? "Starting…" : "Release now"}
					</button>
				</div>
			</dialog>
		</div>,
		document.body,
	);
}
