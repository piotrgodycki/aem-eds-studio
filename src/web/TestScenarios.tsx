import { type Dispatch, type SetStateAction, useState } from "react";
import type { TestCase as Case } from "./api.js";
import { AgentMark, Icon } from "./Icon.js";

/** A scenario or an edge case on the list. Only the picked ones go into the bug. */
export interface ListedCase extends Case {
	id: number;
	picked: boolean;
}

const GROUPS: Array<{ kind: Case["kind"]; title: string }> = [
	{ kind: "scenario", title: "Scenarios" },
	{ kind: "edge", title: "Edge cases" },
];

// Outside the component: the list outlives it when the person closes and opens it again.
let lastId = 0;
const listed = (c: Case, picked: boolean): ListedCase => {
	lastId += 1;
	return { ...c, id: lastId, picked };
};

/**
 * What to test, for the bug being reported: the person's own scenarios and edge
 * cases, and the agent's suggestions, which start unpicked so nothing gets into
 * the bug unread.
 */
export function TestScenarios(props: {
	cases: ListedCase[];
	onChange: Dispatch<SetStateAction<ListedCase[]>>;
	/** The agent needs to know what's wrong before it can suggest anything. */
	canSuggest: boolean;
	onSuggest: () => Promise<Case[]>;
}) {
	const { cases, onChange } = props;
	const [kind, setKind] = useState<Case["kind"]>("scenario");
	const [text, setText] = useState("");
	const [suggesting, setSuggesting] = useState(false);
	const [error, setError] = useState("");

	const change = (id: number, patch: Partial<ListedCase>) =>
		onChange((now) => now.map((c) => (c.id === id ? { ...c, ...patch } : c)));
	const add = () => {
		if (!text.trim()) return;
		const own = listed({ kind, text: text.trim() }, true);
		onChange((now) => [...now, own]);
		setText("");
	};
	const suggest = async () => {
		setSuggesting(true);
		setError("");
		try {
			const found = (await props.onSuggest()).map((c) => listed(c, false));
			// The list may have changed while the agent was reading.
			onChange((now) => [...now, ...found.filter((f) => !now.some((c) => c.text === f.text))]);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setSuggesting(false);
		}
	};

	return (
		<section
			className="test-cases"
			aria-label="What to test"
			onKeyDown={(e) => {
				// The list sits in the picked element's form, where Enter sends a change to the agent.
				if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) e.preventDefault();
			}}
		>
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
												onClick={() => onChange((now) => now.filter((x) => x.id !== c.id))}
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
					onChange={(e) => setKind(e.target.value as Case["kind"])}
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
						if (e.key === "Enter") add();
					}}
				/>
				<button
					type="button"
					className="btn btn-outline btn-sm"
					disabled={!text.trim()}
					onClick={add}
				>
					Add
				</button>
			</div>
			{error && <p className="error small">{error}</p>}
		</section>
	);
}
