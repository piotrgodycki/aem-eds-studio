import { useEffect, useRef, useState } from "react";
import { AemAccounts } from "./AemAccount.js";
import { api, type ContentProposal, type Environment, type Project } from "./api.js";
import { confirmAction } from "./Confirm.js";
import { EnvironmentTag } from "./EnvironmentMenu.js";
import { useEnvironment } from "./environments.js";
import { Icon } from "./Icon.js";

/**
 * A page change the chat's agent proposes, for a content author: "Show the
 * change" has the agent make it (nothing is written yet), the sections that
 * differ show before and after, Accept writes the page to DA or AEM and previews it,
 * and Publish puts it live. A page in AEM asks for the Adobe sign-in first. Each step waits for the person. When the person's
 * AEM role doesn't allow publishing, the card asks a developer instead. In a project
 * with environments the card names its own, and publishing on the live one asks once more.
 */
export function ContentChange(props: {
	project: Project;
	path: string;
	change: string;
	/** The talk moved on: shown greyed, with nothing to press. */
	past?: boolean;
	/** Accepted in words: show the change at once. */
	confirmed?: boolean;
}) {
	const { project, path } = props;
	const current = useEnvironment(project);
	/** Where the change was made (nowhere special in a project without environments): it stays there, whatever is picked later. */
	const [madeFor, setMadeFor] = useState<{ env: Environment | undefined } | null>(null);
	// As it is now: another one may have become the live one in Project settings meanwhile.
	const env = madeFor
		? (project.environments?.find((e) => e.name === madeFor.env?.name) ?? madeFor.env)
		: current;
	const on = env ? ` on ${env.name}` : "";
	const [step, setStep] = useState<"" | "proposing" | "saving" | "publishing" | "asking">("");
	const [proposal, setProposal] = useState<ContentProposal | null>(null);
	const [preview, setPreview] = useState<string | null | undefined>(undefined);
	const [live, setLive] = useState<string | null>(null);
	/** AEM refused the publish: the person's role doesn't allow it. */
	const [refused, setRefused] = useState(false);
	const [asked, setAsked] = useState<{ number: number; url: string } | null>(null);
	const [discarded, setDiscarded] = useState(false);
	const [error, setError] = useState("");
	const [signIn, setSignIn] = useState(false);
	const run = async (what: typeof step, fn: () => Promise<void>) => {
		setStep(what);
		setError("");
		setSignIn(false);
		try {
			await fn();
		} catch (e) {
			setError((e as Error).message);
			if ((e as { refused?: boolean }).refused) setRefused(true);
			setSignIn(!!(e as { signIn?: boolean }).signIn);
		} finally {
			setStep("");
		}
	};
	const propose = () =>
		run("proposing", async () => {
			setMadeFor({ env });
			try {
				setProposal(await api.proposeContent(project.id, path, props.change, env?.name));
			} catch (e) {
				setMadeFor(null);
				throw e;
			}
		});
	const publish = async () => {
		const sure =
			!env?.live ||
			(await confirmAction({
				title: `Publish${on}?`,
				item: path,
				detail: "Visitors see the new text right away.",
				action: "Publish",
				icon: "globe",
			}));
		if (!sure) return;
		await run("publishing", async () =>
			setLive((await api.publishContent(project.id, path, env?.name)).live),
		);
	};
	// A yes in words shows the change once, as the check would.
	const shown = useRef(false);
	useEffect(() => {
		if (!props.confirmed || shown.current) return;
		shown.current = true;
		void propose();
	});

	return (
		<div className={`action-bubble content-change${props.past ? " past" : ""}`}>
			<div className="action-head">
				<span className="action-mark" aria-hidden="true">
					<Icon name="pencil" size={16} />
				</span>
				<span className="action-what">
					<strong>
						Change the page <code>{path}</code>
					</strong>
					<span className="muted small">“{props.change}”</span>
				</span>
				{env && !props.past && <EnvironmentTag env={env} />}
				{!proposal && !props.past && (
					<button
						type="button"
						className="btn btn-outline btn-sm"
						disabled={step !== ""}
						onClick={() => void propose()}
					>
						<Icon name="eye" size={14} />{" "}
						{step === "proposing" ? "The agent is changing it…" : "Show the change"}
					</button>
				)}
			</div>
			{proposal && !discarded && (
				<div className="content-diff">
					{proposal.note && <p className="small">{proposal.note}</p>}
					{proposal.sections.length === 0 && (
						<p className="muted small">The agent changed no words on the page.</p>
					)}
					{proposal.sections.map((s) => (
						<div key={s.section} className="content-section">
							<span className="muted small">Section {s.section}</span>
							<p className="content-before small">
								<span className="muted">Before</span> <s>{s.before || "(none)"}</s>
							</p>
							<p className="content-after small">
								<span className="muted">After</span> {s.after || "(removed)"}
							</p>
						</div>
					))}
					{proposal.editor && (
						<a href={proposal.editor} target="_blank" rel="noreferrer" className="small">
							Open {path} in the Universal Editor ↗
						</a>
					)}
					{preview === undefined ? (
						<div className="row">
							<button
								type="button"
								className="btn btn-ghost btn-sm"
								disabled={step !== ""}
								onClick={() => setDiscarded(true)}
							>
								Discard
							</button>
							<button
								type="button"
								className="btn btn-accent btn-sm push-right"
								disabled={step !== "" || !proposal.sections.length}
								onClick={() =>
									void run("saving", async () =>
										setPreview(
											(await api.saveContent(project.id, path, proposal.file, env?.name)).preview,
										),
									)
								}
							>
								<Icon name="check" size={14} />{" "}
								{step === "saving"
									? "Saving…"
									: env
										? `Save${on} and preview`
										: "Accept and preview"}
							</button>
						</div>
					) : (
						<div className="row">
							{preview ? (
								<a href={preview} target="_blank" rel="noreferrer" className="small">
									Preview {path} ↗
								</a>
							) : (
								<span className="muted small">
									{proposal.editor === undefined
										? "Saved in DA. The preview didn't run, so preview it in DA."
										: "Saved in AEM. The preview didn't run."}
								</span>
							)}
							{live ? (
								<a href={live} target="_blank" rel="noreferrer" className="small push-right">
									Live ↗
								</a>
							) : asked ? (
								<a href={asked.url} target="_blank" rel="noreferrer" className="small push-right">
									A developer was asked in #{asked.number} ↗
								</a>
							) : refused && (!env || env.live) ? (
								<button
									type="button"
									className="btn btn-accent btn-sm push-right"
									disabled={step !== ""}
									onClick={() =>
										void run("asking", async () => {
											setAsked(
												await api.requestPublish(
													project.id,
													path,
													preview,
													props.change,
													env?.name,
												),
											);
											setError("");
										})
									}
								>
									{step === "asking" ? "Asking…" : "Ask a developer to publish"}
								</button>
							) : (
								<button
									type="button"
									className="btn btn-outline btn-sm push-right"
									disabled={step !== ""}
									onClick={() => void publish()}
								>
									{step === "publishing" ? "Publishing…" : `Publish${on}`}
								</button>
							)}
						</div>
					)}
				</div>
			)}
			{discarded && <p className="muted small">Discarded. The page stays as it was.</p>}
			{error && <p className={signIn ? "small" : "error small"}>{error}</p>}
			{signIn && <AemAccounts />}
		</div>
	);
}
