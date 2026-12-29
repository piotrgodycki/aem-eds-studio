import { useState } from "react";
import type { Environment } from "./api.js";
import { EnvironmentTag } from "./EnvironmentMenu.js";
import { authorOf, withoutEnvironment } from "./environments.js";
import { Icon } from "./Icon.js";
import { Row, SwitchRow } from "./SettingsShell.js";

/**
 * Project settings: each AEM environment of the site, one open at a time. They
 * are saved with the rest by Save changes.
 */
export function EnvironmentRows(props: {
	value: Environment[];
	onChange: (list: Environment[]) => void;
}) {
	const { value, onChange } = props;
	const [open, setOpen] = useState(() => value.findIndex((e) => !e.content.url));
	const edit = (index: number, change: Partial<Environment>) =>
		onChange(value.map((e, i) => (i === index ? { ...e, ...change } : e)));
	return (
		<>
			{value.map((e, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the name is being typed, and the rows keep no state
				<div key={i} className="env-item">
					<button
						type="button"
						className="env-item-head"
						aria-expanded={open === i}
						onClick={() => setOpen(open === i ? -1 : i)}
					>
						<EnvironmentTag env={{ ...e, name: e.name || "New environment" }} />
						<span className="mono muted small">{authorOf(e.content) ?? "no AEM author yet"}</span>
						<Icon name="chevron" size={14} />
					</button>
					{open === i && (
						<div className="env-fields">
							<Row label="Name">
								<input
									aria-label="Name"
									maxLength={30}
									value={e.name}
									onChange={(ev) => edit(i, { name: ev.target.value })}
								/>
							</Row>
							<Row
								label="Universal Editor link"
								stacked
								hint="Open any page of this environment in the editor and paste its address."
							>
								<textarea
									rows={1}
									className="mono content-link"
									aria-label="Universal Editor link"
									placeholder="https://experience.adobe.com/#/@org/aem/editor/canvas/author-…"
									value={e.content.url}
									onChange={(ev) =>
										edit(i, {
											content: { source: "ue", url: ev.target.value.replace(/\s+/g, "") },
										})
									}
								/>
								{e.content.url &&
									(authorOf(e.content) ? (
										<p className="ok-text small">AEM author: {authorOf(e.content)}</p>
									) : (
										<p className="warn-text small">There is no AEM author in this link.</p>
									))}
							</Row>
							<Row
								label="Edge Delivery site"
								hint="Its name in the site's address: main--site--owner.aem.live."
							>
								<input
									className="mono"
									aria-label="Edge Delivery site"
									placeholder="site"
									value={e.site}
									onChange={(ev) => edit(i, { site: ev.target.value.trim().toLowerCase() })}
								/>
							</Row>
							<SwitchRow
								label="Visitors see it"
								hint="One environment is live. Publishing there asks once more."
								on={e.live}
								// Turning it on moves it here from another one, so there is always exactly one.
								onChange={() => onChange(value.map((x, j) => ({ ...x, live: j === i })))}
							/>
							<Row label="Remove" hint="Only from the studio. AEM stays as it is.">
								<button
									type="button"
									className="btn btn-outline btn-danger btn-sm"
									onClick={() => {
										setOpen(-1);
										onChange(withoutEnvironment(value, i));
									}}
								>
									<Icon name="trash" size={14} /> Remove
								</button>
							</Row>
						</div>
					)}
				</div>
			))}
			<button
				type="button"
				className="btn btn-ghost btn-sm env-add"
				onClick={() => {
					setOpen(value.length);
					onChange([
						...value,
						{ name: "", content: { source: "ue", url: "" }, site: "", live: false },
					]);
				}}
			>
				<Icon name="plus" size={14} /> Add environment
			</button>
		</>
	);
}
