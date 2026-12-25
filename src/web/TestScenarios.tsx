import { useState } from "react";
import { AgentMark, Icon } from "./Icon.js";

export type TestCaseKind = "scenario" | "edge";

/** One thing to test after the fix. Only the picked ones go into the bug. */
export interface TestCase {
	id: string;
	kind: TestCaseKind;
	text: string;
	picked: boolean;
}

const GROUPS: Array<{ kind: TestCaseKind; title: string }> = [
	{ kind: "scenario", title: "Scenarios" },
	{ kind: "edge", title: "Edge cases" },
];

/**
 * What to test, for the bug being reported: the person's own scenarios and edge
 * cases, and the agent's suggestions, which start unpicked so nothing gets into
 * the bug unread.
 */
export function TestScenarios(props: {
	cases: TestCase[];
	onChange: (cases: TestCase[]) => void;
	/** The agent needs to know what's wrong before it can suggest anything. */
	canSuggest: boolean;
	onSuggest: () => Promise<Array<Pick<TestCase, "kind" | "text">>>;
}) {
	const { cases, onChange } = props;
	const [kind, setKind] = useState<TestCaseKind>("scenario");
	const [text, setText] = useState("");
	const [suggesting, setSuggesting] = useState(false);
	const [error, setError] = useState("");

	const change = (id: string, patch: Partial<TestCase>) =>
		onChange(cases.map((c) => (c.id === id ? { ...c, ...patch } : c)));
	const add = () => {
		if (!text.trim()) return;
		onChange([...cases, { id: crypto.randomUUID(), kind, text: text.trim(), picked: true }]);
		setText("");
	};
	const suggest = async () => {
		setSuggesting(true);
		setError("");
		try {
			const found = await props.onSuggest();
			onChange([...cases, ...found.map((c) => ({ ...c, id: crypto.randomUUID(), picked: false }))]);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setSuggesting(false);
		}
	};

	return (
		<section className="test-cases" aria-label="What to test">
			<div className="test-cases-head">
				<h4>What to test</h4>
				<span className="muted small">Optional. The ticked ones go into the bug.</span>
				<button
					type="button"
					className="btn btn-ghost btn-sm push-right"
					disabled={!props.canSuggest || suggesting}
					title={
						props.canSuggest
							? "The agent reads the block and suggests what to test"
							: "Say what's wrong first"
					}
					onClick={() => void suggest()}
				>
					<AgentMark working={suggesting} /> {suggesting ? "Reading the block…" : "Suggest"}
				</button>
			</div>
			{cases.length > 0 && (
				<div className="test-cases-groups">
					{GROUPS.map((g) => {
						const own = cases.filter((c) => c.kind === g.kind);
						if (!own.length) return null;
						return (
							<div key={g.kind}>
								<h5>{g.title}</h5>
								<ul>
									{own.map((c) => (
										<li key={c.id} className={c.picked ? "picked" : ""}>
											<input
												type="checkbox"
												aria-label={`Put in the bug: ${c.text}`}
												checked={c.picked}
												onChange={(e) => change(c.id, { picked: e.target.checked })}
											/>
											<textarea
												rows={1}
												aria-label="What to test"
												value={c.text}
												onChange={(e) => change(c.id, { text: e.target.value })}
											/>
											<button
												type="button"
												className="icon-btn icon-btn-sm"
												aria-label="Remove"
												title="Remove"
												onClick={() => onChange(cases.filter((x) => x.id !== c.id))}
											>
												<Icon name="close" size={12} />
											</button>
										</li>
									))}
								</ul>
							</div>
						);
					})}
				</div>
			)}
			<div className="test-cases-add">
				<select
					aria-label="Kind"
					value={kind}
					onChange={(e) => setKind(e.target.value as TestCaseKind)}
				>
					<option value="scenario">Scenario</option>
					<option value="edge">Edge case</option>
				</select>
				<input
					aria-label="Add your own"
					placeholder={
						kind === "scenario"
							? "Add a scenario, Enter adds it"
							: "Add an edge case, Enter adds it"
					}
					value={text}
					onChange={(e) => setText(e.target.value)}
					onKeyDown={(e) => {
						// Enter in the box around it would send the text to the agent as a change.
						if (e.key !== "Enter") return;
						e.preventDefault();
						add();
					}}
				/>
			</div>
			{error && <p className="error small">{error}</p>}
		</section>
	);
}
