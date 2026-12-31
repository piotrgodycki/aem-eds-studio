import type { CheckedMeta, SeoProblem } from "./api.js";
import type { CheckProps } from "./Checks.js";
import { CheckTable } from "./CheckTable.js";
import { startMessage } from "./chatAttachments.js";
import { href } from "./router.js";
import {
	inMetaGroup,
	type MetaGroup,
	metaCsv,
	metaRequest,
	sortMeta,
	TAG_NAMES,
	TAGS,
	wrongCanonicalHost,
} from "./siteChecks.js";

export function MetaCheck(props: CheckProps) {
	const { project, check, editors } = props;
	const { pages, origin } = check.audit;
	const count = (group: MetaGroup) => pages.filter((page) => inMetaGroup(page, group)).length;
	const otherHost = wrongCanonicalHost(check.audit);
	const fix = (page: CheckedMeta) => {
		startMessage(project.id, metaRequest(page));
		location.hash = href.project(project.id);
	};
	return (
		<>
			{otherHost && (
				<p className="ck-warn small">
					The canonical links lead to {otherHost}, not to {new URL(origin).host}. It is one setting
					of the site and not of each page: set <code>cdn.prod.host</code> in its configuration.
				</p>
			)}
			<CheckTable<CheckedMeta, MetaGroup>
				className="ck-meta"
				columns={["Page", ...Object.values(TAG_NAMES)]}
				rows={sortMeta(pages)}
				total={`${pages.length} pages`}
				inFilter={inMetaGroup}
				words={(page) => `${page.title} ${page.description}`}
				csv={{ name: "meta.csv", of: metaCsv }}
				nothing="Nothing to fix here."
				filters={[
					{ id: "fix", label: "To fix", count: count("fix") },
					{ id: "title", label: "Title", count: count("title"), tone: "ck-warn" },
					{ id: "description", label: "Description", count: count("description"), tone: "ck-warn" },
					{ id: "image", label: "Image", count: count("image"), tone: "ck-warn" },
					{ id: "noindex", label: "Noindex", count: count("noindex"), tone: "ck-warn" },
					{ id: "all", label: "All", count: pages.length },
				]}
			>
				{(page) => (
					<>
						<span className="ck-page" title={page.description || undefined}>
							<span>{page.title || "No title"}</span>
							<a
								className="mono"
								href={editors?.[page.path] || origin + page.path}
								target="_blank"
								rel="noreferrer"
								title={editors?.[page.path] ? "Open it in the editor" : "Open the page"}
							>
								{page.path}
							</a>
						</span>
						{TAGS.map((tag) => (
							<Mark
								key={tag}
								label={TAG_NAMES[tag]}
								problem={page.problems.find((p) => p.tag === tag)}
							/>
						))}
						<span>
							{page.problems.length > 0 && (
								<button
									type="button"
									className="btn btn-outline btn-sm"
									title="Starts a message to your agent. You finish and send it."
									onClick={() => fix(page)}
								>
									Fix
								</button>
							)}
						</span>
					</>
				)}
			</CheckTable>
		</>
	);
}

/** What doesn't fit a narrow column is in the title. */
const short = ({ tag, detail }: SeoProblem) =>
	detail === "Missing" || detail === "noindex"
		? detail
		: tag === "canonical"
			? "Elsewhere"
			: tag === "robots"
				? "Blocked"
				: detail;

function Mark(props: { label: string; problem: SeoProblem | undefined }) {
	const { label, problem } = props;
	if (!problem)
		return (
			<span className="ck-ok" data-label={label} title="OK">
				✓
			</span>
		);
	const failed = problem.level === "fail";
	return (
		<span className={failed ? "poor" : "ck-warn"} data-label={label} title={problem.detail}>
			{failed ? "✕" : "!"} {short(problem)}
		</span>
	);
}
