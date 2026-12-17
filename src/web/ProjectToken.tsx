import { useEffect, useState } from "react";
import { api, type Project, type ProjectTokenKind, type TokenStatus } from "./api.js";
import { Hidden } from "./Performance.js";

const TOKENS: Record<ProjectTokenKind, { title: string; text: string; env: string }> = {
	da: {
		title: "DA token",
		text: "For changing the site's pages from the chat: the agent proposes a change, you accept it, and the studio writes the page in DA. Kept in the keychain.",
		env: "DA_TOKEN",
	},
	aem: {
		title: "AEM token",
		text: "Your own token for the site (the x-auth-token the Sidekick sends) or an admin API key. Your role on the site decides whether Publish works. Without the publish role, the studio asks a developer instead. Kept in the keychain.",
		env: "EDS_ADMIN_TOKEN",
	},
};

/**
 * A project token (DA, or the person's AEM token) in Project settings. It is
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
		<section className="settings-section">
			<h3>{info.title}</h3>
			<p className="muted small">{info.text}</p>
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
						placeholder={state.saved ? "Token saved" : info.title}
						value={token}
						onChange={setToken}
					/>
					<button type="submit" className="btn btn-accent btn-sm" disabled={!token}>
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
					{state.env
						? `The token comes from ${info.env}.`
						: `Set ${info.env} where the studio runs.`}
				</p>
			)}
			{error && <p className="error small">{error}</p>}
		</section>
	);
}
