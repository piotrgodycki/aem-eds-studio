import { useEffect, useState } from "react";
import { api, type Project, type RumSite, type TokenStatus } from "./api.js";
import { Hidden } from "./Hidden.js";
import { Icon } from "./Icon.js";
import { Row } from "./SettingsShell.js";
import { explorerLink } from "./vitals.js";

/** The list's choice for a domain the project isn't known by. */
const OTHER = "other";

/**
 * The site's speed data in Project settings: the domain Adobe records visits for,
 * its RUM domain key and the way to Adobe's own dashboard. The domain is saved with
 * the rest of the draft, the key on its own, as it goes to the keychain.
 */
export function RumRows(props: {
	project: Project;
	domain: string;
	onDomain: (domain: string) => void;
}) {
	const { project, domain } = props;
	const [sites, setSites] = useState<RumSite[]>([]);
	/** The domain is typed, not picked: it isn't one the project is known by. */
	const [typed, setTyped] = useState(false);
	const savedDomain = project.rumDomain ?? "";
	useEffect(() => {
		api.rumSites(project.id).then(
			(found) => {
				setSites(found);
				setTyped(!!savedDomain && !found.some((site) => site.host === savedDomain));
			},
			() => setSites([]),
		);
	}, [project.id, savedDomain]);
	return (
		<>
			<Row label="Site" stacked hint="The domain Adobe records real visits for.">
				<div className="row">
					{sites.length > 0 && (
						<select
							className="mono"
							aria-label="Site"
							value={typed ? OTHER : domain}
							onChange={(e) => {
								setTyped(e.target.value === OTHER);
								props.onDomain(e.target.value === OTHER ? "" : e.target.value);
							}}
						>
							<option value="" disabled>
								Pick the site
							</option>
							{sites.map((site) => (
								<option key={site.host} value={site.host}>
									{site.host} ({site.from})
								</option>
							))}
							<option value={OTHER}>Another domain…</option>
						</select>
					)}
					{(typed || sites.length === 0) && (
						<input
							className="mono"
							aria-label="Domain"
							placeholder="www.example.com"
							value={domain}
							onChange={(e) => props.onDomain(e.target.value.trim())}
							autoComplete="off"
						/>
					)}
				</div>
			</Row>
			<RumKeyRow project={project} />
			<Row
				label="RUM Explorer"
				hint="The same data on Adobe's own dashboard. It asks for the domain key."
			>
				<a
					className="btn btn-outline btn-sm"
					href={explorerLink(domain)}
					target="_blank"
					rel="noreferrer"
				>
					<Icon name="external" size={14} /> Open
				</a>
			</Row>
		</>
	);
}

/** The RUM domain key: kept in the keychain on the studio's computer, it never comes back to the page. */
function RumKeyRow(props: { project: Project }) {
	const id = props.project.id;
	const [state, setState] = useState<TokenStatus | null>(null);
	const [key, setKey] = useState("");
	const [error, setError] = useState("");
	const [saved, setSaved] = useState(false);
	useEffect(() => {
		api.rumKey(id).then(setState, () => setState(null));
	}, [id]);
	if (!state) return null;
	return (
		<Row
			label="RUM domain key"
			stacked
			hint="Adobe issues it for the site's domain. It only reads the measurements. Paste it here, not into a chat. Kept in the keychain."
		>
			{state.canSave ? (
				<form
					className="row"
					onSubmit={async (e) => {
						e.preventDefault();
						setError("");
						setSaved(false);
						try {
							setState(await api.saveRumKey(id, key));
							setKey("");
							setSaved(true);
						} catch (err) {
							setError((err as Error).message);
						}
					}}
				>
					<Hidden
						label="RUM domain key"
						placeholder={state.saved ? "Saved. Paste a new one to replace it" : "Domain key"}
						value={key}
						onChange={setKey}
					/>
					<button type="submit" className="btn btn-outline btn-sm" disabled={!key}>
						Save
					</button>
					{state.saved && (
						<button
							type="button"
							className="btn btn-ghost btn-sm"
							onClick={async () => setState(await api.clearRumKey(id))}
						>
							Remove
						</button>
					)}
					{saved && <span className="muted small">Saved.</span>}
				</form>
			) : (
				<p className="muted small">
					{state.env
						? "It comes from EDS_RUM_DOMAINKEY."
						: "Set EDS_RUM_DOMAINKEY where the studio runs."}
				</p>
			)}
			{error && <p className="error small">{error}</p>}
		</Row>
	);
}
