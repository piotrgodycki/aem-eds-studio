import { useEffect, useState } from "react";
import { api, type Project, type TokenStatus } from "./api.js";
import type { TrackerDraft } from "./projectDraft.js";
import { Row } from "./SettingsShell.js";

const NAMES = { github: "GitHub", jira: "Jira", ado: "Azure DevOps" } as const;

/** Where QA reports go: the project's tracker, else GitHub Issues. */
export const reportsTo = (project: Pick<Project, "tracker"> | null) =>
	NAMES[project?.tracker?.kind ?? "github"];

/**
 * The draft's ticket in the team's tracker, from its branch: feature/STUDIO-12 is
 * STUDIO-12 in Jira, or work item 12 in Azure DevOps.
 */
export function ticketLink(
	project: Pick<Project, "tracker" | "ticketKey"> | null,
	branch: string | undefined,
): { label: string; url: string } | null {
	const t = project?.tracker;
	const key = project?.ticketKey;
	const m = key && branch ? new RegExp(`^(?:feature|bug)/${key}-(\\d+)$`).exec(branch) : null;
	if (!t || !m) return null;
	return t.kind === "jira"
		? { label: `${key}-${m[1]}`, url: `${t.site}/browse/${key}-${m[1]}` }
		: {
				label: `Work item ${m[1]}`,
				url: `${t.org}/${encodeURIComponent(t.project)}/_workitems/edit/${m[1]}`,
			};
}

/** The project's settings, for what depends on its tracker. */
export function useProject(id: string): Project | null {
	const [project, setProject] = useState<Project | null>(null);
	useEffect(() => {
		api.project(id).then(setProject, () => setProject(null));
	}, [id]);
	return project;
}

/**
 * Project settings: Jira or Azure DevOps for QA reports and ticket links, with
 * its token. The values are saved with the rest by Save changes. `tokenCheck`
 * changes when a token was saved, so its state is read again.
 */
export function TrackerRows(props: {
	projectId: string;
	value: TrackerDraft;
	onChange: (t: TrackerDraft) => void;
	tokenCheck: number;
}) {
	const { value: t, tokenCheck } = props;
	const set = (patch: Partial<TrackerDraft>) => props.onChange({ ...t, ...patch });
	const [status, setStatus] = useState<TokenStatus | null>(null);
	useEffect(() => {
		void tokenCheck;
		api.trackerToken(props.projectId).then(setStatus, () => setStatus(null));
	}, [props.projectId, tokenCheck]);

	return (
		<>
			<Row
				label="Tracker"
				hint="Where QA reports from review go, and where a draft's ticket links to. Jira uses the ticket key as its project."
			>
				<fieldset className="seg">
					<legend className="sr-only">Tracker</legend>
					{(["github", "jira", "ado"] as const).map((k) => (
						<button
							key={k}
							type="button"
							className={t.kind === k ? "on" : ""}
							aria-pressed={t.kind === k}
							onClick={() => set({ kind: k })}
						>
							{k === "github" ? "GitHub Issues" : NAMES[k]}
						</button>
					))}
				</fieldset>
			</Row>
			{t.kind !== "github" && (
				<Row
					label={`${NAMES[t.kind]} account`}
					stacked
					hint={
						status && !status.canSave
							? status.env
								? "The token comes from EDS_TRACKER_TOKEN."
								: "Set EDS_TRACKER_TOKEN for the token."
							: "The token is kept in the keychain."
					}
				>
					{t.kind === "jira" ? (
						<>
							<input
								className="mono"
								aria-label="Jira site"
								placeholder="https://acme.atlassian.net"
								value={t.site}
								onChange={(e) => set({ site: e.target.value.trim() })}
							/>
							<input
								aria-label="Email of the token's account"
								placeholder="Email of the token's account"
								value={t.email}
								onChange={(e) => set({ email: e.target.value.trim() })}
							/>
						</>
					) : (
						<>
							<input
								className="mono"
								aria-label="Azure DevOps organization"
								placeholder="https://dev.azure.com/acme"
								value={t.org}
								onChange={(e) => set({ org: e.target.value.trim() })}
							/>
							<input
								aria-label="Azure DevOps project"
								placeholder="Project"
								value={t.project}
								onChange={(e) => set({ project: e.target.value })}
							/>
						</>
					)}
					{status?.canSave && (
						<input
							type="password"
							autoComplete="off"
							aria-label="API token"
							placeholder={
								status.saved
									? "Token saved in the keychain. Paste a new one to replace it"
									: t.kind === "jira"
										? "API token (id.atlassian.com, Security)"
										: "Personal access token with Work Items read and write"
							}
							value={t.token}
							onChange={(e) => set({ token: e.target.value.trim() })}
						/>
					)}
				</Row>
			)}
		</>
	);
}
