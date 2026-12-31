import { type ReactNode, useState } from "react";
import { api, type OpenedPull, type Ticket } from "./api.js";
import type { CheckProps } from "./Checks.js";
import { confirmAction } from "./Confirm.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { PullLink } from "./PullLink.js";
import { TicketField, usesTickets } from "./TicketField.js";

export function SitemapCheck(props: CheckProps) {
	const { sitemap } = props.check.audit;
	const [leaveOut, setLeaveOut] = useState(true);
	const [add, setAdd] = useState(true);
	const onComputer = useOnComputer();
	return (
		<>
			<section className="home-box ck-list">
				{sitemap.files.map((file) => (
					<div className="ck-line" key={file.path}>
						<strong>{file.path}</strong>
						<span className={file.status === 200 ? "muted small" : "poor small"}>
							{file.status === 200
								? file.addresses
									? `${file.addresses} addresses`
									: "No addresses of its own"
								: `Answers ${file.status ?? "nothing"}`}
						</span>
					</div>
				))}
				{!sitemap.files.length && <Line tone="poor" title="The site has no sitemap" />}
				<Line
					tone="poor"
					title="In the sitemap, but not pages for visitors"
					paths={sitemap.parts}
					tick={onComputer && { label: "Leave out", on: leaveOut, set: setLeaveOut }}
				/>
				<Line
					tone="poor"
					title="Published, but not in the sitemap"
					paths={sitemap.files.length ? sitemap.missing : []}
					tick={onComputer && { label: "Add", on: add, set: setAdd }}
				/>
				<Line
					tone="poor"
					title="In the sitemap, but they don't open or they redirect"
					paths={sitemap.broken.map((b) => `${b.path} ${b.status ?? "no answer"}`)}
					good="Every address in it opens"
				/>
				<Line
					tone="poor"
					title="In the sitemap, but marked noindex"
					paths={sitemap.noindex}
					good="No page with noindex is in it"
				/>
				<Line
					tone="poor"
					title="In the sitemap, but robots.txt keeps search engines out"
					paths={sitemap.blocked}
				/>
				<Line
					tone="poor"
					title="It names another domain"
					paths={sitemap.otherHosts.map((o) => `${o.host} in ${o.file}`)}
				/>
				<Line
					tone="poor"
					title="More than 50,000 addresses, which search engines don't read"
					paths={sitemap.tooLong}
				/>
				{sitemap.undated > 0 && (
					<Line tone="warn" title={`${sitemap.undated} addresses don't say when they changed`} />
				)}
				<Line
					tone="warn"
					title="Languages without hreflang. The pull request doesn't add it"
					paths={sitemap.withoutHreflang}
				/>
				{sitemap.inRobots === false && (
					<Line tone="warn" title="robots.txt doesn't name the sitemap" />
				)}
			</section>
			{onComputer && <Settings {...props} leaveOut={leaveOut} add={add} />}
		</>
	);
}

const MARKS = { good: ["good", "✓"], warn: ["ck-warn", "!"], poor: ["poor", "✕"] } as const;
const SHOWN = 12;

/** One finding. With an empty list it is the good news, or nothing. */
function Line(props: {
	tone: "warn" | "poor";
	title: string;
	paths?: string[];
	good?: string;
	tick?: false | { label: string; on: boolean; set: (on: boolean) => void };
}) {
	const { paths, tick } = props;
	const [all, setAll] = useState(false);
	const fine = paths?.length === 0;
	if (fine && !props.good) return null;
	const [className, mark] = MARKS[fine ? "good" : props.tone];
	return (
		<div className="ck-line">
			<span className={`ck-mark ${className}`}>{mark}</span>
			<span>
				{fine ? props.good : props.title}
				{paths && !fine && (
					<span className="mono muted ck-paths">
						{paths.slice(0, all ? undefined : SHOWN).join("  ")}{" "}
						{!all && paths.length > SHOWN && (
							<button type="button" className="link-btn" onClick={() => setAll(true)}>
								and {paths.length - SHOWN} more
							</button>
						)}
					</span>
				)}
			</span>
			{tick && (
				<label className="push-right ck-tick">
					<input type="checkbox" checked={tick.on} onChange={(e) => tick.set(e.target.checked)} />
					{tick.label}
				</label>
			)}
		</div>
	);
}

/** The pull request with the sitemap's settings, and what follows its merge. */
function Settings(props: CheckProps & { leaveOut: boolean; add: boolean }) {
	const { project, env, check, leaveOut, add } = props;
	const tickets = usesTickets(project);
	const [ticket, setTicket] = useState<Ticket>({ type: "feature", number: "" });
	const [busy, setBusy] = useState<"pull" | "apply" | null>(null);
	const [opened, setOpened] = useState<OpenedPull | null>(null);
	const [note, setNote] = useState<ReactNode>(null);
	const [error, setError] = useState("");
	const [upToDate, setUpToDate] = useState(false);
	const pull = opened ?? check.pull;

	const run = async (what: "pull" | "apply", work: () => Promise<void>) => {
		setBusy(what);
		setError("");
		setNote(null);
		await work().catch((e) => setError((e as Error).message));
		setBusy(null);
	};
	const open = () =>
		run("pull", async () => {
			const done = await api.sitemapPull(project.id, {
				environment: env?.name,
				leaveOut,
				add,
				...(tickets && { ticket }),
			});
			setOpened(done.pull);
			setUpToDate(!done.pull);
			if (done.leftOut.length)
				setNote(
					`Not added, because the settings leave them out on purpose: ${done.leftOut.join(", ")}.`,
				);
			else if (!done.pull)
				setNote("The files already say this. Apply them if the site still shows the old sitemap.");
			props.reload();
		});
	const apply = async () => {
		const ok = await confirmAction({
			title: "Apply the sitemap's settings to the site?",
			item: env?.name ?? project.name,
			detail:
				"Uses the files on the main branch, indexes every page again and makes the sitemap again. Visitors and search engines get the new one.",
			action: "Apply to the site",
			icon: "globe",
		});
		if (!ok) return;
		await run("apply", async () => {
			await api.applySitemap(project.id, env?.name);
			setNote("Done. Crawl again to check it.");
		});
	};
	return (
		<section className="home-box ck-write">
			<strong>Write the sitemap's settings</strong>
			<p className="muted small">
				Opens a pull request with <code>helix-query.yaml</code> and <code>helix-sitemap.yaml</code>:
				which pages are in the sitemap, on which domain, and when each one changed. The header, the
				footer, fragments and pages marked noindex stay out.
			</p>
			<div className="ck-steps">
				{tickets && project.ticketKey && (
					<TicketField ticketKey={project.ticketKey} value={ticket} onChange={setTicket} />
				)}
				<button
					type="button"
					className={`btn btn-sm ${pull ? "btn-outline" : "btn-accent"}`}
					disabled={!!busy || (tickets && !ticket.number)}
					onClick={() => void open()}
				>
					<Icon name="branch" size={14} />{" "}
					{busy === "pull" ? "Opening…" : pull ? "Open another" : "Open a pull request"}
				</button>
				{pull && <PullLink pull={pull} />}
			</div>
			{(pull || upToDate) && (
				<div className="ck-steps">
					<button
						type="button"
						className="btn btn-outline btn-sm"
						disabled={!!busy}
						onClick={() => void apply()}
					>
						<Icon name="globe" size={14} /> {busy === "apply" ? "Applying…" : "Apply to the site"}
					</button>
					{pull && <span className="muted small">After the merge.</span>}
				</div>
			)}
			{note && <p className="small">{note}</p>}
			{error && <p className="error small">{error}</p>}
		</section>
	);
}
