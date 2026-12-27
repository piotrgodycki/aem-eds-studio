import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api, type Project, type SharedTemplate, type TemplateShare } from "./api.js";
import { Icon } from "./Icon.js";

const label = (share: TemplateShare) =>
	({
		team: "Team",
		changed: "Changed here",
		review: `In review #${share.pull?.number}`,
		local: "Only on this computer",
	})[share.state];

export function ShareTag({ share }: { share: TemplateShare }) {
	return (
		<span className={`tag share-tag share-${share.state}`}>
			{share.state === "team" && <Icon name="check" size={11} />} {label(share)}
		</span>
	);
}

/** Over the builder when the open template isn't the same as the team's. */
export function TeamBar(props: {
	share: TemplateShare;
	onShare: () => void;
	onRevert: () => void;
}) {
	const { share } = props;
	if (share.state === "team") return null;
	const pull = share.pull && `#${share.pull.number}`;
	const text = {
		local: "This template is only on this computer.",
		review: `Waiting in pull request ${pull}. The team gets it once it is merged.`,
		changed: pull
			? `You changed this template. Pull request ${pull} has an earlier version.`
			: "You changed this template. The team still has their version.",
	}[share.state];
	const action =
		share.state === "local"
			? "Share with the team"
			: pull
				? `Update ${pull}`
				: "Update for the team";
	return (
		<div className="team-bar">
			<span className={`share-dot share-${share.state}`} />
			<span className="small">{text}</span>
			<span className="row push-right">
				{share.state === "changed" && share.onMain && (
					<button type="button" className="btn btn-ghost btn-sm" onClick={props.onRevert}>
						Back to the team's version
					</button>
				)}
				{share.state === "review" ? (
					<a
						className="btn btn-outline btn-sm"
						href={share.pull?.url}
						target="_blank"
						rel="noreferrer"
					>
						Open {pull} ↗
					</a>
				) : (
					<button type="button" className="btn btn-outline btn-sm" onClick={props.onShare}>
						{action}
					</button>
				)}
			</span>
		</div>
	);
}

/** A dialog that Escape closes, over the whole window. */
export function TemplateDialog(props: {
	title: string;
	wide?: boolean;
	onClose: () => void;
	children: ReactNode;
}) {
	const { onClose } = props;
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	return createPortal(
		<div className="dialog-backdrop">
			<dialog
				open
				className={`dialog panel${props.wide ? " dialog-page" : ""}`}
				aria-modal="true"
				aria-label={props.title}
			>
				<h2>{props.title}</h2>
				{props.children}
			</dialog>
		</div>,
		document.body,
	);
}

/** Opens the pull request that adds, updates or removes the team's template. */
export function ShareDialog(props: {
	project: Project;
	template: SharedTemplate;
	remove?: boolean;
	/** Called on close; `asked` when a pull request was opened. */
	onClose: (asked: boolean) => void;
}) {
	const { project, template, remove } = props;
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [pull, setPull] = useState<{ number: number; url: string; warning?: string } | null>(null);
	const { onMain } = template.share;
	const open = async () => {
		setBusy(true);
		setError("");
		try {
			// The builder saves a moment after a change, so what is on the screen goes first.
			if (!remove) await api.saveTemplate(project.id, template);
			setPull(await api.shareTemplate(project.id, template.name, remove));
		} catch (e) {
			setError((e as Error).message);
		}
		setBusy(false);
	};
	const what = remove ? "removes" : onMain ? "updates" : "adds";
	const then = remove
		? "Once it is merged, the template is gone for everyone. Pages made from it stay."
		: "Once it is merged, everyone who opens this project in the studio can start pages from it.";
	return (
		<TemplateDialog
			title={
				remove ? "Remove it for the team?" : onMain ? "Update for the team" : "Share with the team"
			}
			onClose={() => props.onClose(!!pull)}
		>
			{pull ? (
				<p className="small">
					<a href={pull.url} target="_blank" rel="noreferrer">
						Pull request #{pull.number} ↗
					</a>{" "}
					is open. {then}
					{pull.warning && <span className="muted"> {pull.warning}</span>}
				</p>
			) : (
				<>
					<p className="muted small">
						Opens a pull request that {what} <strong>{template.title}</strong>{" "}
						{remove ? "from" : "in"} the repository. {then}
					</p>
					<div className="share-file">
						<Icon name={remove ? "minus" : onMain ? "pencil" : "plus"} size={13} />
						<code>.studio/templates/{template.name}.json</code>
					</div>
				</>
			)}
			{error && <p className="error small">{error}</p>}
			<div className="row template-name-actions share-actions">
				<button type="button" className="btn btn-ghost" onClick={() => props.onClose(!!pull)}>
					{pull ? "Close" : "Cancel"}
				</button>
				{!pull && (
					<button
						type="button"
						className="btn btn-accent"
						disabled={busy}
						onClick={() => void open()}
					>
						{busy ? "Opening…" : "Open pull request"}
					</button>
				)}
			</div>
		</TemplateDialog>
	);
}
