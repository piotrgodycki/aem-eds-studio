import { type ReactNode, useState } from "react";
import { Icon } from "./Icon.js";

export interface Filter<G extends string> {
	id: G;
	label: string;
	count: number;
	tone?: "poor" | "ck-warn";
}

function saveCsv(name: string, text: string): void {
	const a = document.createElement("a");
	// The mark at the start makes Excel read the letters outside English.
	a.href = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: "text/csv" }));
	a.download = name;
	a.click();
	URL.revokeObjectURL(a.href);
}

const STEP = 100;

/** The search, the filters, the CSV and the rows, the same for Redirects and Meta. */
export function CheckTable<T extends { path: string }, G extends string>(props: {
	className: string;
	columns: string[];
	rows: T[];
	total: string;
	filters: Filter<G>[];
	inFilter: (row: T, filter: G) => boolean;
	/** What else the search looks through. */
	words?: (row: T) => string;
	csv: { name: string; of: (rows: T[]) => string };
	nothing: string;
	children: (row: T) => ReactNode;
}) {
	const [picked, setPicked] = useState(props.filters[0].id);
	const [find, setFind] = useState("");
	const [limit, setLimit] = useState(STEP);
	const wanted = find.trim().toLowerCase();
	const rows = props.rows.filter(
		(row) =>
			props.inFilter(row, picked) &&
			`${row.path} ${props.words?.(row) ?? ""}`.toLowerCase().includes(wanted),
	);
	return (
		<section>
			<div className="sites-tools">
				<label className="tpl-find">
					<Icon name="search" size={14} />
					<input
						type="search"
						aria-label="Find"
						placeholder={`Find in ${props.total}`}
						value={find}
						onChange={(e) => setFind(e.target.value)}
					/>
				</label>
				<fieldset className="seg">
					{props.filters.map((f) => (
						<button
							key={f.id}
							type="button"
							aria-pressed={f.id === picked}
							className={f.id === picked ? "on" : ""}
							onClick={() => {
								setPicked(f.id);
								setLimit(STEP);
							}}
						>
							{f.label} <span className={f.count ? f.tone : undefined}>{f.count}</span>
						</button>
					))}
				</fieldset>
				<button
					type="button"
					className="btn btn-outline btn-sm"
					disabled={!rows.length}
					title="The rows shown here, for a spreadsheet"
					onClick={() => saveCsv(props.csv.name, props.csv.of(rows))}
				>
					<Icon name="download" size={14} /> CSV
				</button>
			</div>
			{rows.length ? (
				<div className={`ck-table ${props.className}`}>
					<div className="ck-row ck-head">
						{props.columns.map((column) => (
							<span key={column}>{column}</span>
						))}
						<span />
					</div>
					{rows.slice(0, limit).map((row) => (
						<div className="ck-row" key={row.path}>
							{props.children(row)}
						</div>
					))}
				</div>
			) : (
				<p className="muted">{wanted ? "Nothing matches." : props.nothing}</p>
			)}
			{rows.length > limit && (
				<button
					type="button"
					className="btn btn-ghost btn-sm ck-more"
					onClick={() => setLimit(limit + STEP)}
				>
					Show more ({rows.length - limit} left)
				</button>
			)}
		</section>
	);
}
