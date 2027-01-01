import { type ReactNode, useEffect, useMemo, useState } from "react";
import { api, desktop, type Repo, type Status } from "./api.js";
import { ChooseRepos, ConnectGitHubButton } from "./GitHubConnect.js";
import { Icon } from "./Icon.js";

/**
 * Pick a repository from GitHub or a folder on this computer: for Add project,
 * and for a repository linked to one. `onGithub` and `onFolder` do the work, and
 * an error they throw shows here.
 */
export function RepoSource(props: {
	status: Status | null;
	onConnected: (g: Status["github"]) => void;
	onClose: () => void;
	onGithub: (fullName: string) => Promise<void>;
	onFolder: (path: string) => Promise<void>;
	/** The button on each repository. */
	action: string;
	/** Which folder to choose, under the button that opens the picker. */
	folderHint: ReactNode;
	/** An example path, when the folder is not an Edge Delivery site. */
	folderPlaceholder?: string;
}) {
	const github = props.status?.github.connected;
	const installUrl = props.status?.github.installUrl;
	const [tab, setTab] = useState<"github" | "local">(
		github === false && !props.status?.github.canSignIn ? "local" : "github",
	);
	const [repos, setRepos] = useState<Repo[] | null>(null);
	const [filter, setFilter] = useState("");
	const [path, setPath] = useState("");
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");

	useEffect(() => {
		if (tab === "github" && github && !repos)
			api.repos().then(setRepos, (e: Error) => setError(e.message));
	}, [tab, github, repos]);
	// Back from picking repositories on GitHub: read the list again.
	useEffect(() => {
		if (!installUrl) return;
		const reload = () => setRepos(null);
		window.addEventListener("focus", reload);
		return () => window.removeEventListener("focus", reload);
	}, [installUrl]);

	const shown = useMemo(
		() =>
			(repos ?? [])
				.filter((r) => r.fullName.toLowerCase().includes(filter.toLowerCase()))
				.slice(0, 50),
		[repos, filter],
	);

	const add = async (fn: () => Promise<void>, label: string) => {
		setBusy(label);
		setError("");
		try {
			await fn();
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy("");
		}
	};

	return (
		<section className="panel">
			<div className="tabs">
				<button
					type="button"
					className={tab === "github" ? "on" : ""}
					onClick={() => setTab("github")}
				>
					<Icon name="github" /> From GitHub
				</button>
				<button
					type="button"
					className={tab === "local" ? "on" : ""}
					onClick={() => setTab("local")}
				>
					<Icon name="folder" /> Local folder
				</button>
				<button type="button" className="btn btn-ghost close" onClick={props.onClose}>
					Cancel
				</button>
			</div>
			{tab === "github" &&
				(github ? (
					<>
						<input
							className="wide"
							placeholder="Filter your repositories…"
							value={filter}
							onChange={(e) => setFilter(e.target.value)}
						/>
						{!repos && !error && <p className="muted">Loading repositories…</p>}
						{repos?.length === 0 && (
							<p className="muted">
								{installUrl
									? "No repositories yet. Install the studio's GitHub App on some."
									: "No repositories found for this token."}
							</p>
						)}
						<ul className="repo-list">
							{shown.map((r) => (
								<li key={r.fullName}>
									<div>
										<strong>{r.fullName}</strong>
										{r.private && <span className="tag">private</span>}
										{r.description && <div className="muted small">{r.description}</div>}
									</div>
									<button
										type="button"
										className="btn btn-outline"
										disabled={!!busy}
										onClick={() => add(() => props.onGithub(r.fullName), r.fullName)}
									>
										{busy === r.fullName ? "Cloning…" : props.action}
									</button>
								</li>
							))}
						</ul>
						{installUrl && <ChooseRepos href={installUrl} />}
					</>
				) : (
					<div className="connect-gh">
						{props.status?.github.off ? (
							<p className="muted">GitHub is turned off in Settings: add a local folder.</p>
						) : props.status?.github.canSignIn ? (
							<>
								<p className="muted">
									Connect GitHub to pick a repository. The token stays in this computer's keychain.
								</p>
								<ConnectGitHubButton onConnected={props.onConnected} />
							</>
						) : (
							<p className="muted">
								Not connected to GitHub. Paste a token in Settings, or start the studio with{" "}
								<code>GITHUB_TOKEN</code> set.
							</p>
						)}
					</div>
				))}
			{tab === "local" && (
				<div className="local-pick">
					{desktop && (
						<>
							<button
								type="button"
								className="btn btn-accent"
								disabled={!!busy}
								onClick={async () => {
									const dir = await desktop?.pickFolder();
									if (dir) void add(() => props.onFolder(dir), "local");
								}}
							>
								<Icon name="folder" /> {busy ? "Opening…" : "Choose folder…"}
							</button>
							<p className="muted small">{props.folderHint}</p>
						</>
					)}
					<details open={!desktop}>
						<summary className={desktop ? "muted small" : "sr-only"}>Or paste a path</summary>
						<form
							className="row"
							onSubmit={(e) => {
								e.preventDefault();
								void add(() => props.onFolder(path.trim()), "local");
							}}
						>
							<input
								className="wide mono"
								placeholder={props.folderPlaceholder ?? "/Users/you/projects/my-eds-site"}
								aria-label="Folder path"
								value={path}
								onChange={(e) => setPath(e.target.value)}
							/>
							<button
								type="submit"
								className={desktop ? "btn btn-outline" : "btn btn-accent"}
								disabled={!path.trim() || !!busy}
							>
								{busy ? "Opening…" : "Open"}
							</button>
						</form>
					</details>
				</div>
			)}
			{error && <p className="error">{error}</p>}
		</section>
	);
}
