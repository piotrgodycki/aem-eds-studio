import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api, type IssueKind, type IssueTemplates, type Project } from "./api.js";
import { Icon } from "./Icon.js";
import { IssueEditor } from "./IssueEditor.js";
import { ISSUE_KINDS, KindIcon } from "./issueKinds.js";
import { TeamNote, useTeamSettings } from "./TeamSettings.js";

/**
 * The project's issue templates, one per kind: the sections every issue of that
 * kind has, with a hint under each, and the rules the agent keeps to. Saved for
 * the project, so every issue reads the same whoever writes it.
 */
export function IssueTemplatesDialog(props: {
	project: Project;
	templates: IssueTemplates;
	/** The kind the form is on, shown first. */
	kind: IssueKind;
	onSaved: (templates: IssueTemplates) => void;
	onClose: () => void;
}) {
	const { templates, onClose } = props;
	/** With the templates saved here, for how they stand against the team's. */
	const [project, setProject] = useState(props.project);
	const team = useTeamSettings(project, setProject);
	const [kind, setKind] = useState(props.kind);
	const [sections, setSections] = useState(templates[kind].sections);
	const [rules, setRules] = useState(templates[kind].rules);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [saved, setSaved] = useState(false);
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	const show = (k: IssueKind, from: IssueTemplates = templates) => {
		setKind(k);
		setSections(from[k].sections);
		setRules(from[k].rules);
		setError("");
	};
	const changed = sections !== templates[kind].sections || rules !== templates[kind].rules;
	const send = async (b: { sections: string; rules: string } | { reset: true }) => {
		setBusy(true);
		setError("");
		setSaved(false);
		try {
			const next = await api.saveIssueTemplate(project.id, kind, b);
			setProject(await api.project(project.id));
			props.onSaved(next);
			show(kind, next);
			setSaved(true);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	return createPortal(
		<div className="dialog-backdrop">
			<dialog open className="issue-tpl" aria-modal="true" aria-labelledby="issue-tpl-title">
				<div className="issue-tpl-head">
					<div>
						<h2 id="issue-tpl-title">Issue templates</h2>
						<p className="muted small">
							Every issue of a type is written with the same sections, whoever writes it.
						</p>
					</div>
					<button
						type="button"
						className="icon-btn icon-btn-sm push-right"
						aria-label="Close"
						onClick={onClose}
					>
						<Icon name="close" size={12} />
					</button>
				</div>
				<div className="issue-tpl-body">
					<div className="issue-tpl-nav" role="tablist" aria-label="Type">
						{ISSUE_KINDS.map((k) => (
							<button
								key={k.kind}
								type="button"
								role="tab"
								aria-selected={kind === k.kind}
								className={kind === k.kind ? "on" : ""}
								onClick={() => show(k.kind)}
							>
								<KindIcon kind={k.kind} />
								{k.name}
								<span className="issue-tpl-state">
									{templates[k.kind].edited ? "edited" : "default"}
								</span>
							</button>
						))}
					</div>
					<div className="issue-tpl-main">
						<div className="issue-field small">
							<span className="muted">Sections, with a hint under each</span>
							<IssueEditor
								// A kind's own editor, so switching the kind never carries text over.
								key={kind}
								label="The template's sections"
								value={sections}
								onChange={setSections}
							/>
						</div>
						<label className="issue-field small">
							<span className="muted">Rules for the agent (optional)</span>
							<textarea
								rows={2}
								value={rules}
								placeholder="Short sentences. Always name the page and the device."
								onChange={(e) => setRules(e.target.value)}
							/>
						</label>
						{error && <p className="error small">{error}</p>}
					</div>
				</div>
				<TeamNote state={team} field="issueTemplates" />
				<div className="issue-tpl-foot">
					<button
						type="button"
						className="btn btn-ghost btn-sm"
						disabled={busy || !templates[kind].edited}
						onClick={() => void send({ reset: true })}
					>
						<Icon name="undo" size={13} /> Back to the default
					</button>
					<span className="push-right row row-middle">
						{saved && !changed && <span className="muted small">Saved.</span>}
						<button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
							Close
						</button>
						<button
							type="button"
							className="btn btn-accent btn-sm"
							disabled={busy || !changed}
							onClick={() => void send({ sections, rules })}
						>
							Save for the project
						</button>
					</span>
				</div>
			</dialog>
		</div>,
		document.body,
	);
}
