import { useState } from "react";
import { api, type Project, type RepoCheck } from "./api.js";
import { MARK, TONE } from "./Performance.js";

/**
 * Who can merge into the default branch: the GitHub rules that let everyone
 * open pull requests but only developers approve them. Read on demand, since
 * it asks GitHub through eds repo check.
 */
export function RepoCheckSetting(props: { project: Project }) {
	const [result, setResult] = useState<RepoCheck | null>(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const check = async () => {
		setBusy(true);
		setError("");
		try {
			setResult(await api.repoCheck(props.project.id));
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	const open = result?.checks.some((c) => c.status !== "pass");
	return (
		<section className="settings-section">
			<h3>Who can merge</h3>
			<p className="muted small">
				Everyone can open a pull request. Only developers should approve and merge it, and GitHub's
				rules on the default branch decide that.
			</p>
			{result && (
				<ul className="cdn-checks">
					{result.checks.map((c) => (
						<li key={c.name}>
							<span className={TONE[c.status]} aria-hidden="true">
								{MARK[c.status]}
							</span>
							<span>
								<span className="sr-only">{c.status}: </span>
								{c.name} <span className="muted small">{c.message}</span>
							</span>
						</li>
					))}
				</ul>
			)}
			<div className="row">
				<button
					type="button"
					className="btn btn-outline btn-sm"
					disabled={busy}
					onClick={() => void check()}
				>
					{busy ? "Checking…" : result ? "Check again" : "Check the rules"}
				</button>
				{result && open && (
					<a
						href={`https://github.com/${result.repo}/settings/rules`}
						target="_blank"
						rel="noreferrer"
						className="small push-right"
					>
						Set the rules on GitHub ↗
					</a>
				)}
			</div>
			{error && <p className="error small">{error}</p>}
		</section>
	);
}
