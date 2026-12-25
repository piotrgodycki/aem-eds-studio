import { useEffect, useState } from "react";
import { api, desktop, type UpdateState } from "./api.js";
import { Icon } from "./Icon.js";

/**
 * The desktop app's update, in the side menu's foot. A new version opens a note
 * above it. "Later" folds the note into the pill, which stays until the update.
 */
export function UpdatePill() {
	const [update, setUpdate] = useState<UpdateState | null>(null);
	/** The version whose note was put off. The next version opens a note again. */
	const [putOff, setPutOff] = useState<string>();
	const [agentsWorking, setAgentsWorking] = useState(0);
	useEffect(() => {
		const bridge = desktop?.update;
		if (!bridge) return;
		void bridge.state().then(setUpdate);
		return bridge.onChange(setUpdate);
	}, []);
	if (!update || !desktop?.update) return null;

	if (update.state === "downloading")
		return (
			<span className="pill" title={`Downloading version ${update.version ?? ""}`}>
				<span className="dot dot-running" />
				<span className="side-text">
					Update {update.percent !== undefined ? `${update.percent}%` : "…"}
				</span>
			</span>
		);
	if (update.state !== "ready" && update.state !== "available") return null;

	const install = () => void desktop?.update?.install();
	// Restarting stops the agents, so it asks first when any is at work.
	const start = async () => {
		if (!update.inPlace) return install();
		const jobs = await api.allJobs().catch(() => []);
		const working = jobs.filter((j) => j.status === "running" || j.status === "queued").length;
		if (!working) return install();
		setPutOff(undefined);
		setAgentsWorking(working);
	};
	const later = () => {
		setAgentsWorking(0);
		setPutOff(update.version);
	};
	const action = update.inPlace ? "Restart to update" : "Download";

	if (putOff === update.version)
		return (
			<button
				type="button"
				className="pill pill-update"
				aria-label={`${action}: version ${update.version}`}
				title={`${action}: version ${update.version}`}
				onClick={() => void start()}
			>
				<Icon name="download" size={14} />
				<span className="side-text">{action}</span>
			</button>
		);
	return (
		<div className="update-note" role="status">
			<button
				type="button"
				className="update-note-close"
				aria-label="Later"
				title="Later"
				onClick={later}
			>
				<Icon name="close" size={14} />
			</button>
			<strong>Version {update.version} is out</strong>
			<p>
				{agentsWorking
					? `${agentsWorking === 1 ? "An agent is" : `${agentsWorking} agents are`} still working. Restarting stops the work.`
					: update.inPlace
						? "It is downloaded. Restart the studio to use it."
						: "Download it and install it over this one."}
			</p>
			<div className="update-note-foot">
				<button
					type="button"
					className="btn btn-accent btn-sm"
					onClick={() => (agentsWorking ? install() : void start())}
				>
					{agentsWorking ? "Restart anyway" : update.inPlace ? "Restart now" : action}
				</button>
				<a
					className="small"
					href={`https://github.com/piotrgodycki/aem-eds-studio/releases/tag/v${update.version}`}
					target="_blank"
					rel="noreferrer"
				>
					What's new
				</a>
			</div>
		</div>
	);
}
