import { useCallback, useEffect, useState } from "react";
import { api, type Project, type Status } from "./api.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { RepoSource } from "./RepoSource.js";
import { href } from "./router.js";
import { ADD_PROJECT_EVENT } from "./Tutorial.js";

export function Projects(props: {
	status: Status | null;
	onGithub: (g: Status["github"]) => void;
}) {
	const onComputer = useOnComputer();
	const [projects, setProjects] = useState<Project[] | null>(null);
	const [adding, setAdding] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");

	const load = useCallback(
		() => api.projects().then(setProjects, (e: Error) => setError(e.message)),
		[],
	);
	useEffect(() => {
		void load();
	}, [load]);
	useEffect(() => {
		const open = () => setAdding(true);
		window.addEventListener(ADD_PROJECT_EVENT, open);
		return () => window.removeEventListener(ADD_PROJECT_EVENT, open);
	}, []);

	const open = (p: Project) => {
		setAdding(false);
		location.hash = href.project(p.id);
	};

	return (
		<main className="page">
			<div className="page-head">
				<div>
					<span className="eyebrow">Studio</span>
					<h1>Projects</h1>
					<p className="muted">The Edge Delivery sites you work on.</p>
				</div>
				{onComputer && (
					<div className="row">
						<label
							className="btn btn-outline"
							title="Import a project from a .studio.json settings file"
						>
							Import project
							<input
								type="file"
								accept="application/json,.json"
								className="sr-only"
								onChange={async (e) => {
									const file = e.target.files?.[0];
									e.target.value = "";
									if (!file) return;
									setError("");
									try {
										const { project, created } = await api.importSettings(
											JSON.parse(await file.text()),
										);
										setNotice(
											created
												? `Imported ${project.name}.`
												: `Updated ${project.name} from the file.`,
										);
										void load();
									} catch (err) {
										setError((err as Error).message);
									}
								}}
							/>
						</label>
						<button type="button" className="btn btn-accent" onClick={() => setAdding(true)}>
							<Icon name="plus" /> Add project
						</button>
					</div>
				)}
			</div>
			{error && <p className="error">{error}</p>}
			{notice && <p className="ok-text">{notice}</p>}
			{adding && (
				<RepoSource
					status={props.status}
					onConnected={props.onGithub}
					onClose={() => setAdding(false)}
					onGithub={async (repo) => open(await api.addGithub(repo))}
					onFolder={async (path) => open(await api.addLocal(path))}
					action="Add"
					folderHint={
						<>
							An Edge Delivery project: the folder with <code>fstab.yaml</code> or{" "}
							<code>blocks/</code>.
						</>
					}
				/>
			)}
			{projects && projects.length === 0 && !adding && (
				<div className="empty">
					<p>No projects yet.</p>
					<p className="muted">Add one from GitHub or a local folder.</p>
				</div>
			)}
			<div className="cards">
				{projects?.map((p) => (
					<a key={p.id} className="card" href={href.project(p.id)}>
						<span className="eyebrow">
							<Icon name={p.source.type === "github" ? "github" : "folder"} size={13} />{" "}
							{p.source.type === "github" ? "GitHub" : "Local folder"}
						</span>
						<strong>{p.name}</strong>
						<span className="muted mono small">
							{/* A renamed project still says which repository it is. */}
							{p.source.type === "github" && p.name !== p.source.repo ? p.source.repo : p.path}
						</span>
						{p.linked && (
							<span className="muted small">
								Works with {p.linked.map((l) => l.name).join(", ")}
							</span>
						)}
					</a>
				))}
			</div>
		</main>
	);
}
