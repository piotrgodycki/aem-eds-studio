import { useState } from "react";
import { api, type CheckedAddress, type IssueTarget } from "./api.js";
import type { CheckProps } from "./Checks.js";
import { CheckTable } from "./CheckTable.js";
import { confirmAction } from "./Confirm.js";
import { startMessage } from "./chatAttachments.js";
import { Icon } from "./Icon.js";
import { useOnComputer } from "./Pairing.js";
import { href } from "./router.js";
import {
	type AddressGroup,
	addressesCsv,
	bugReport,
	DEAD_REDIRECT,
	inGroup,
	linkedFrom,
	redirectRow,
	sortAddresses,
	whatHappens,
} from "./siteChecks.js";

export function RedirectsCheck(props: CheckProps) {
	const { addresses, deadRedirects, origin } = props.check.audit;
	const count = (group: AddressGroup) => addresses.filter((a) => inGroup(a, group)).length;
	const old = count("old");
	return (
		<>
			<CheckTable<CheckedAddress, AddressGroup>
				className="ck-redirects"
				columns={["Status", "Address", "What happens", "Linked from"]}
				rows={sortAddresses(addresses)}
				total={`${addresses.length} addresses`}
				inFilter={inGroup}
				words={(a) => `${a.leadsTo.join(" ")} ${a.linkedFrom.join(" ")}`}
				csv={{ name: "redirects.csv", of: addressesCsv }}
				nothing="Nothing here."
				filters={[
					{ id: "look", label: "To look at", count: count("look") },
					{ id: "500", label: "500", count: count("500"), tone: "poor" },
					{ id: "404", label: "404", count: count("404"), tone: "poor" },
					{ id: "302", label: "302", count: count("302"), tone: "ck-warn" },
					{ id: "301", label: "301", count: count("301") },
					{ id: "200", label: "200", count: count("200") },
					...(old ? [{ id: "old" as const, label: "Old addresses", count: old }] : []),
				]}
			>
				{(a) => (
					<>
						<span className={`ck-code s${String(a.status ?? 5)[0]} c${a.status}`}>
							{a.status ?? "none"}
						</span>
						<a
							className="mono ck-address"
							href={origin + a.path}
							target="_blank"
							rel="noreferrer"
							title={a.path}
						>
							{a.path}
						</a>
						<span className={a.problem ? "ck-warn" : "ck-text"} title={whatHappens(a)}>
							{whatHappens(a)}
						</span>
						<span className="mono muted" title={a.linkedFrom.join("\n")}>
							{linkedFrom(a)}
						</span>
						<span>
							<Action {...props} address={a} />
						</span>
					</>
				)}
			</CheckTable>
			{deadRedirects.length > 0 && (
				<section className="home-box">
					<strong>Rows of the redirects sheet that do nothing</strong>
					{deadRedirects.map(({ source, problem }) => (
						<div className="ck-line" key={source}>
							<span className="ck-mark poor">✕</span>
							<span>
								<span className="mono">{source}</span>
								<span className="muted small ck-paths">{DEAD_REDIRECT[problem]}</span>
							</span>
						</div>
					))}
				</section>
			)}
			<OldAddresses key={props.old.join()} old={props.old} crawl={props.crawl} />
		</>
	);
}

/** What a person can do about one address, if anything. */
function Action(props: CheckProps & { address: CheckedAddress }) {
	const { address: a, project } = props;
	const failing = a.status === null || a.status >= 500;
	if (failing) return <Report {...props} />;
	const missing = a.status === 404 || a.status === 410;
	if (missing && a.links && !a.old)
		return (
			<button
				type="button"
				className="btn btn-outline btn-sm"
				title="Starts a message to your agent. You finish and send it."
				onClick={() => {
					const more =
						a.links > a.linkedFrom.length ? ` and ${a.links - a.linkedFrom.length} more` : "";
					startMessage(
						project.id,
						`The link to ${a.path} leads to a page that doesn't exist. It is on ${a.linkedFrom.join(", ")}${more}. Change it to `,
					);
					location.hash = href.project(project.id);
				}}
			>
				Fix the link
			</button>
		);
	if (missing || a.problem === "chain" || a.problem === "broken") return <CopyRow address={a} />;
	return null;
}

function CopyRow(props: { address: CheckedAddress }) {
	const [copied, setCopied] = useState(false);
	return (
		<button
			type="button"
			className="btn btn-outline btn-sm"
			title="A row for the redirects sheet, ready to paste: Source and Destination"
			onClick={() =>
				// A phone on plain http has no clipboard.
				void navigator.clipboard?.writeText(redirectRow(props.address)).then(
					() => setCopied(true),
					() => setCopied(false),
				)
			}
		>
			<Icon name={copied ? "check" : "copy"} size={13} /> {copied ? "Copied" : "Redirect"}
		</button>
	);
}

/** The project's tracker when it is set up, else GitHub: where a new issue goes by default too. */
const whereTo = (targets: IssueTarget[]) =>
	["tracker", "github"].flatMap((id) => targets.filter((t) => t.id === id && t.ready))[0];

/** The issues opened while the page is open, so the same failure isn't reported twice. */
const reported = new Map<string, { label: string; url: string }>();

function Report(props: CheckProps & { address: CheckedAddress }) {
	const { project, address, check } = props;
	const key = `${check.audit.origin}${address.path}`;
	const sent = reported.get(key);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const send = async () => {
		setBusy(true);
		setError("");
		try {
			const to = whereTo(await api.issueTargets(project.id));
			if (!to) throw new Error("Connect GitHub or a tracker in Project settings first.");
			const { title, body } = bugReport(address, check.audit.origin);
			const ok = await confirmAction({
				title: "Report this as a bug?",
				item: title,
				detail: `Opens an issue in ${to.name} (${to.where}).`,
				action: "Open the issue",
				icon: "bug",
			});
			if (!ok) return;
			const done = await api.newIssue(project.id, {
				kind: "bug",
				title,
				body,
				to: [to.id],
				found: true,
			});
			if (!done.created[0]) throw new Error(done.failed[0]?.error ?? "The issue wasn't opened.");
			reported.set(key, done.created[0]);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	const onComputer = useOnComputer();
	if (sent)
		return (
			<a href={sent.url} target="_blank" rel="noreferrer">
				{sent.label} ↗
			</a>
		);
	if (!onComputer) return null;
	return (
		<button
			type="button"
			className={`btn btn-outline btn-sm${error ? " error" : ""}`}
			title={error || undefined}
			disabled={busy}
			onClick={() => void send()}
		>
			{busy ? "Opening…" : error ? "Try again" : "Report"}
		</button>
	);
}

/** After a move from another site: do its addresses still lead somewhere? */
function OldAddresses(props: Pick<CheckProps, "old" | "crawl">) {
	const { crawl, old } = props;
	const [text, setText] = useState(old.join("\n"));
	return (
		<details className="home-box ck-old">
			<summary>
				<strong>Old addresses</strong>{" "}
				<span className="muted small">
					{old.length
						? `${old.length} from the site before this one`
						: "Moved from another site? Check that its addresses still lead somewhere."}
				</span>
			</summary>
			<p className="muted small">
				One on each line, or a CSV with the address in the first column. Take them from the old
				site's sitemap, Search Console or analytics.
			</p>
			<textarea
				rows={6}
				aria-label="Old addresses"
				className="mono"
				placeholder={"/old/page.html\nhttps://www.example.com/shop?id=12"}
				value={text}
				onChange={(e) => setText(e.target.value)}
			/>
			<button
				type="button"
				className="btn btn-outline btn-sm"
				disabled={!crawl || text === old.join("\n")}
				onClick={() => crawl?.(text)}
			>
				<Icon name="play" size={14} /> Save and crawl
			</button>
		</details>
	);
}
