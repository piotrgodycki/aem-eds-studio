import { useEffect, useState } from "react";
import { api, type LinkedRepo, type Project, type Status } from "./api.js";
import { Icon } from "./Icon.js";
import { RepoSource } from "./RepoSource.js";
import { Group, Row } from "./SettingsShell.js";

/** The repositories a project works with. Linking, unlinking and a note (when its field is left) save at once. */
export function LinkedRepos(props: { project: Project; onSaved: (p: Project) => void }) {
	const { project, onSaved } = props;
	const linked = project.linked ?? [];
	const [status, setStatus] = useState<Status | null>(null);
	const [adding, setAdding] = useState(false);
	const [error, setError] = useState("");
	useEffect(() => {
		api.status().then(setStatus, () => {});
	}, []);

	const save = async (next: LinkedRepo[]) => {
		setError("");
		try {
			onSaved(await api.setLinked(project.id, next));
		} catch (e) {
			setError((e as Error).message);
		}
	};
	const link = async (source: { repo: string } | { path: string }) => {
		onSaved(await api.linkRepo(project.id, source));
		setAdding(false);
	};

	return (
		<>
			<Group>
				{linked.map((l) => (
					<Row
						key={l.path}
						label={l.name}
						stacked
						hint="What it is for, so the agent knows when to look there."
					>
						<div className="row">
							<input
								aria-label={`What ${l.name} is for`}
								placeholder="The shared blocks and design tokens"
								maxLength={300}
								defaultValue={l.note}
								onBlur={(e) => {
									const note = e.target.value.trim();
									if (note !== (l.note ?? ""))
										void save(linked.map((x) => (x.path === l.path ? { ...x, note } : x)));
								}}
							/>
							<button
								type="button"
								className="btn btn-outline btn-sm"
								onClick={() => void save(linked.filter((x) => x.path !== l.path))}
							>
								Unlink
							</button>
						</div>
					</Row>
				))}
				{!adding && (
					<Row
						label="Link a repository"
						hint="From GitHub or a folder on this computer. It doesn't have to be an Edge Delivery site."
					>
						<button type="button" className="btn btn-accent btn-sm" onClick={() => setAdding(true)}>
							<Icon name="plus" size={14} /> Link
						</button>
					</Row>
				)}
			</Group>
			{adding && (
				<RepoSource
					status={status}
					onConnected={(github) => setStatus((s) => s && { ...s, github })}
					onClose={() => setAdding(false)}
					onGithub={(repo) => link({ repo })}
					onFolder={(path) => link({ path })}
					action="Link"
					folderHint="The folder of a git repository."
				/>
			)}
			{error && <p className="error small">{error}</p>}
		</>
	);
}
