import { useEffect, useState } from "react";
import { api, type Project, type ProjectTokenKind, type TokenStatus } from "./api.js";
import { Hidden } from "./Hidden.js";
import { Row } from "./SettingsShell.js";

const TOKENS: Record<ProjectTokenKind, { title: string; text: string; env: string }> = {
	slack: {
		title: "Slack webhook",
		text: "An incoming webhook of your Slack channel (https://hooks.slack.com/services/…). A new issue can be announced there. Kept in the keychain.",
		env: "EDS_SLACK_WEBHOOK",
	},
	cdn: {
		title: "CDN purge key",
		text: "Only for Adobe's CDN of AEM as a Cloud Service, from its settings in Cloud Manager. The Soft and Whole site ways of clearing the cache use it. Kept in the keychain.",
		env: "EDS_CDN_PURGE_KEY",
	},
	da: {
		title: "DA token",
		text: "For changing pages from the chat, once you accept a change. Kept in the keychain.",
		env: "DA_TOKEN",
	},
	aem: {
		title: "AEM token",
		text: "The x-auth-token the Sidekick sends, or an admin API key. Publish needs the publish role on the site, else the studio asks a developer. Kept in the keychain.",
		env: "EDS_ADMIN_TOKEN",
	},
};

/**
 * A project token (DA, the person's AEM token, the CDN's purge key or the Slack webhook) in Project settings. It is
 * kept in the keychain on the studio's computer and never comes back to the page.
 */
export function ProjectTokenSetting(props: { project: Project; kind: ProjectTokenKind }) {
	const { project, kind } = props;
	const info = TOKENS[kind];
	const [state, setState] = useState<TokenStatus | null>(null);
	const [token, setToken] = useState("");
	const [error, setError] = useState("");
	const [saved, setSaved] = useState(false);
	useEffect(() => {
		api.projectToken(project.id, kind).then(setState, () => setState(null));
	}, [project.id, kind]);
	if (!state) return null;
	return (
		<Row label={info.title} stacked hint={info.text}>
			{state.canSave ? (
				<form
					className="row"
					onSubmit={async (e) => {
						e.preventDefault();
						setError("");
						setSaved(false);
						try {
							setState(await api.saveProjectToken(project.id, kind, token));
							setToken("");
							setSaved(true);
						} catch (err) {
							setError((err as Error).message);
						}
					}}
				>
					<Hidden
						label={info.title}
						placeholder={state.saved ? "Saved. Paste a new one to replace it" : info.title}
						value={token}
						onChange={setToken}
					/>
					<button type="submit" className="btn btn-outline btn-sm" disabled={!token}>
						Save
					</button>
					{state.saved && (
						<button
							type="button"
							className="btn btn-ghost btn-sm"
							onClick={async () => setState(await api.clearProjectToken(project.id, kind))}
						>
							Remove
						</button>
					)}
					{saved && <span className="muted small">Saved.</span>}
				</form>
			) : (
				<p className="muted small">
					{state.env ? `It comes from ${info.env}.` : `Set ${info.env} where the studio runs.`}
				</p>
			)}
			{error && <p className="error small">{error}</p>}
		</Row>
	);
}
