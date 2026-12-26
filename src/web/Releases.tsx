import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
	api,
	type Project,
	type Release,
	type ReleasePage,
	type ReleasePull,
	type ReleasesData,
	type RepoCheck,
} from "./api.js";
import { markStep } from "./firstSteps.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { MARK, TONE } from "./Performance.js";
import { ReleaseDialog } from "./ReleaseDialog.js";
import { ReleaseSteps, releaseLine } from "./ReleaseSteps.js";
import { pageNote, readyPulls, releaseSize, releaseState } from "./releaseList.js";
import { href } from "./router.js";

/** What can go out and what went out, and a way to read it again. */
function useReleases(projectId: string) {
	const [data, setData] = useState<ReleasesData | null>(null);
	const [error, setError] = useState("");
	/** A local folder with no GitHub repository: nothing is wrong, there is just nothing to release from. */
	const [noRepo, setNoRepo] = useState(false);
	const load = useCallback(
		() =>
			api.releases(projectId).then(
				(d) => {
					setData(d);
					setError("");
				},
				(e: Error & { status?: number }) => {
					if (e.status === 404) setNoRepo(true);
					else setError(e.message);
				},
			),
		[projectId],
	);
	useEffect(() => {
		void load();
	}, [load]);
	return { data, error, noRepo, load };
}

function NoRepository() {
	return (
		<p className="board-note muted small">
			<Icon name="github" size={13} /> Releases come from GitHub's pull requests, and this project's
			folder has no GitHub repository. Push it to GitHub and they show here.
		</p>
	);
}

function StateTag(props: { release: Release }) {
	const { label, tone } = releaseState(props.release);
	return <span className={`tag ${tone}`}>{label}</span>;
}

function Preview(props: { url: string }) {
	return (
		<a className="btn btn-ghost btn-sm" href={props.url} target="_blank" rel="noreferrer">
			Preview <Icon name="external" size={13} />
		</a>
	);
}

/** One thing that can go out, with its tick on the computer. */
function ReadyRow(props: {
	icon: "branch" | "globe";
	/** Not set on a paired device, which can look but not release. */
	pick?: { on: boolean; toggle: () => void };
	title: string;
	line: string;
	note?: string | null;
	tags?: ReactNode;
	url: string;
	preview: string;
}) {
	const content = (
		<>
			{props.pick && <input type="checkbox" checked={props.pick.on} onChange={props.pick.toggle} />}
			<Icon name={props.icon} />
			<span className="release-main">
				<span>{props.title}</span>
				<span className="muted small">{props.line}</span>
				{props.note && <span className="small warn-text">{props.note}</span>}
			</span>
		</>
	);
	return (
		<li className="release-row">
			{props.pick ? (
				// biome-ignore lint/a11y/noLabelWithoutControl: the checkbox is in `content`
				<label className="release-pick">{content}</label>
			) : (
				<div className="release-pick">{content}</div>
			)}
			{props.tags && <span className="release-tags">{props.tags}</span>}
			<a className="btn btn-ghost btn-sm" href={props.url} target="_blank" rel="noreferrer">
				GitHub <Icon name="external" size={13} />
			</a>
			<Preview url={props.preview} />
		</li>
	);
}

const pullLine = (p: ReleasePull) =>
	[
		`#${p.number}`,
		p.branch,
		p.approvedBy.length ? `approved by ${p.approvedBy.join(", ")}` : `by ${p.author}`,
	].join(" · ");
const pageLine = (p: ReleasePage) =>
	[`Asked by ${p.askedBy}`, p.change].filter(Boolean).join(" · ");

/** What was checked on a pull request. A missing approval or QA isn't a stop when GitHub's rules don't ask for it, but it shows. */
function PullTags(props: { pull: ReleasePull }) {
	const { ci, qaPassed, approvedBy } = props.pull;
	return (
		<>
			{approvedBy.length === 0 && <span className="tag warn">Not reviewed</span>}
			{ci === "success" ? (
				<span className="tag ok">Checks passed</span>
			) : (
				<span className="tag warn">No checks</span>
			)}
			{qaPassed && <span className="tag ok">QA passed</span>}
		</>
	);
}

function WaitingList(props: { pulls: ReleasePull[] }) {
	if (props.pulls.length === 0)
		return <p className="muted small">Nothing is held back. Draft pull requests aren't listed.</p>;
	return (
		<ul className="release-list">
			{props.pulls.map((p) => (
				<li key={p.number} className="release-row">
					<Icon name="branch" />
					<span className="release-main">
						<a href={p.url} target="_blank" rel="noreferrer">
							{p.title}
						</a>
						<span className="muted small">{pullLine(p)}</span>
					</span>
					<span
						className={`tag ${/failed|Conflicts|Changes/.test(p.waitsFor ?? "") ? "bad" : "warn"}`}
					>
						{p.waitsFor}
					</span>
				</li>
			))}
		</ul>
	);
}

/** The latest release: its steps while it runs, and what the check found after it. */
function LatestRelease(props: { project: Project; release: Release }) {
	const { project, release } = props;
	const [copied, setCopied] = useState(false);
	return (
		<section className="release-card">
			<div className="release-head">
				<h3>{release.title}</h3>
				<StateTag release={release} />
				{release.notes && (
					<button
						type="button"
						className="btn btn-outline btn-sm push-right"
						onClick={() =>
							navigator.clipboard.writeText(release.notes).then(
								() => setCopied(true),
								() => setCopied(false),
							)
						}
					>
						<Icon name={copied ? "check" : "copy"} size={14} />{" "}
						{copied ? "Copied" : "Copy the notes"}
					</button>
				)}
			</div>
			<p className="muted small">{releaseLine(release)}</p>
			<ReleaseSteps steps={release.steps} />
			{release.status === "done" && project.rumDomain && (
				<p className="muted small">
					Speed for real visitors shows after a day in{" "}
					<a href={href.performance(project.id)}>Performance</a>.
				</p>
			)}
		</section>
	);
}

function PastReleases(props: { releases: Release[] }) {
	return (
		<section>
			<div className="release-head">
				<h3>Past releases</h3>
			</div>
			<ul className="release-list">
				{props.releases.map((r) => (
					<li key={r.id}>
						<details className="release-past">
							<summary className="release-row">
								<Icon name="rocket" />
								<span className="release-main">
									<span>{r.title}</span>
									<span className="muted small">{releaseLine(r)}</span>
								</span>
								<StateTag release={r} />
							</summary>
							<div className="release-body">
								<ReleaseSteps steps={r.steps} />
								{r.notes && <p className="release-notes small">{r.notes}</p>}
							</div>
						</details>
					</li>
				))}
			</ul>
		</section>
	);
}

const toggled = (list: number[], n: number) =>
	list.includes(n) ? list.filter((x) => x !== n) : [...list, n];

/** The Releases screen: pick what goes live, see it go, and what went before. */
export function Releases(props: { project: Project }) {
	const { project } = props;
	const onComputer = useOnComputer();
	const { data, error, noRepo, load } = useReleases(project.id);
	const [pickedPulls, setPickedPulls] = useState<number[]>([]);
	const [pickedPages, setPickedPages] = useState<number[]>([]);
	const [reviewing, setReviewing] = useState(false);
	/** The latest release while it runs, read on its own so GitHub isn't asked every time. */
	const [live, setLive] = useState<Release | null>(null);
	const latest = live ?? data?.releases[0] ?? null;
	const running = latest?.status === "running";
	const close = useCallback(() => setReviewing(false), []);

	useEffect(() => {
		if (!running) return;
		const timer = setInterval(() => {
			api.latestRelease(project.id).then(
				(r) => {
					setLive(r);
					if (r?.status !== "running") void load();
				},
				() => {},
			);
		}, 2000);
		return () => clearInterval(timer);
	}, [running, project.id, load]);

	if (noRepo) return <NoRepository />;
	if (!data) return <p className={error ? "error" : "muted"}>{error || "Asking GitHub…"}</p>;
	const ready = readyPulls(data);
	// What was picked may have gone out or been held back since.
	const pulls = ready.filter((p) => pickedPulls.includes(p.number));
	const pages = data.pages.filter((p) => pickedPages.includes(p.issue));
	const canPick = onComputer && !running;
	return (
		<div className="releases">
			{error && <p className="error small">{error}</p>}
			{latest && <LatestRelease project={project} release={latest} />}
			<section>
				<div className="release-head">
					<h3>Ready to release</h3>
					<button
						type="button"
						className="btn btn-outline btn-sm push-right"
						onClick={() => void load()}
					>
						Refresh
					</button>
				</div>
				{ready.length + data.pages.length === 0 ? (
					<p className="muted small">Nothing is ready to release.</p>
				) : (
					<ul className="release-list">
						{ready.map((p) => (
							<ReadyRow
								key={p.number}
								icon="branch"
								pick={
									canPick
										? {
												on: pickedPulls.includes(p.number),
												toggle: () => setPickedPulls(toggled(pickedPulls, p.number)),
											}
										: undefined
								}
								title={p.title}
								line={pullLine(p)}
								tags={<PullTags pull={p} />}
								url={p.url}
								preview={p.preview}
							/>
						))}
						{data.pages.map((p) => (
							<ReadyRow
								key={p.issue}
								icon="globe"
								pick={
									canPick
										? {
												on: pickedPages.includes(p.issue),
												toggle: () => setPickedPages(toggled(pickedPages, p.issue)),
											}
										: undefined
								}
								title={p.path}
								line={pageLine(p)}
								note={pageNote(p, pages.includes(p) ? pulls.map((x) => x.number) : null)}
								url={p.url}
								preview={p.preview}
							/>
						))}
					</ul>
				)}
				{!onComputer && (
					<p className="muted small">Releases start only on the studio's computer.</p>
				)}
			</section>
			{canPick && pulls.length + pages.length > 0 && (
				<div className="release-bar">
					<span>
						<strong>{releaseSize(pulls.length, pages.length)}</strong>{" "}
						<span className="muted">in this release</span>
					</span>
					<button
						type="button"
						className="btn btn-accent push-right"
						onClick={() => {
							markStep("release-reviewed");
							setReviewing(true);
						}}
					>
						Review the release
					</button>
				</div>
			)}
			<section>
				<div className="release-head">
					<h3>Not ready yet</h3>
				</div>
				<WaitingList pulls={data.pulls.filter((p) => p.waitsFor)} />
			</section>
			{data.releases.length > 1 && (
				<PastReleases releases={data.releases.filter((r) => r.id !== latest?.id)} />
			)}
			{reviewing && (
				<ReleaseDialog
					pulls={pulls}
					pages={pages}
					onClose={close}
					onRelease={async (notes) => {
						const started = await api.startRelease(project.id, {
							pulls: pulls.map(({ number, sha }) => ({ number, sha })),
							pages: pages.map((p) => p.issue),
							notes,
						});
						markStep("release-started");
						setLive(started);
						setPickedPulls([]);
						setPickedPages([]);
						close();
					}}
				/>
			)}
		</div>
	);
}

/** Who can merge, as GitHub's rules say, since the studio's role locks nothing. */
function WhoCanRelease(props: { projectId: string }) {
	const [rules, setRules] = useState<RepoCheck | null>(null);
	const [error, setError] = useState("");
	useEffect(() => {
		api.repoCheck(props.projectId).then(setRules, (e: Error) => setError(e.message));
	}, [props.projectId]);
	return (
		<section className="release-card">
			<div className="release-head">
				<h3>Who can release</h3>
				<span className="muted small">Set in GitHub and AEM, not in the studio</span>
			</div>
			{!rules && <p className="muted small">{error || "Reading GitHub's rules…"}</p>}
			{rules && (
				<ul className="cdn-checks">
					{rules.checks.map((c) => (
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
			<p className="muted small release-notes">Publishing a page needs the publish role in AEM.</p>
		</section>
	);
}

/** The DevOps Home: how the last release went, what is ready, what waits, and who can release. */
export function DevOpsHome(props: { project: Project }) {
	const { project } = props;
	const onComputer = useOnComputer();
	const { data, error, noRepo } = useReleases(project.id);
	const ready = data ? readyPulls(data) : [];
	const last = data?.releases[0];
	if (noRepo) return <NoRepository />;
	return (
		<div className="releases">
			{last && (
				<section className="release-card">
					<div className="release-head">
						<h3>Last release: {last.title}</h3>
						<StateTag release={last} />
					</div>
					<p className="muted small">{releaseLine(last)}</p>
				</section>
			)}
			<section className="release-card" data-tour="home-ready">
				<div className="release-head">
					<h3>
						{data
							? `Ready to release: ${releaseSize(ready.length, data.pages.length) || "nothing yet"}`
							: "Ready to release"}
					</h3>
					<a className="btn btn-accent btn-sm push-right" href={href.releases(project.id)}>
						<Icon name="rocket" size={14} /> Open Releases
					</a>
				</div>
				{!data && (
					<p className={error ? "error small" : "muted small"}>{error || "Asking GitHub…"}</p>
				)}
				<ul className="home-rows">
					{ready.map((p) => (
						<li key={p.number}>
							<Icon name="branch" /> {p.title}
							<span className="push-right muted small">#{p.number}</span>
						</li>
					))}
					{data?.pages.map((p) => (
						<li key={p.issue}>
							<Icon name="globe" /> {p.path}
							<span className="push-right muted small">Asked by {p.askedBy}</span>
						</li>
					))}
				</ul>
			</section>
			<section data-tour="home-waits">
				<div className="release-head">
					<h3>What holds the rest back</h3>
				</div>
				{data && <WaitingList pulls={data.pulls.filter((p) => p.waitsFor)} />}
			</section>
			{onComputer && data && <WhoCanRelease projectId={project.id} />}
		</div>
	);
}
