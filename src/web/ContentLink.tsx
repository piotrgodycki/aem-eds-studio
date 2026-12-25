import { useEffect, useState } from "react";
import { api, type ContentInfo, type ContentLink, type Project } from "./api.js";
import { Icon } from "./Icon.js";
import { Row } from "./SettingsShell.js";

const SHORT: Record<ContentLink["source"], string> = { da: "DA", ue: "UE" };
const LONG: Record<ContentLink["source"], string> = {
	da: "Document Authoring",
	ue: "Universal Editor",
};

/** The project's content link, read again when its saved one changes. */
export function useContent(project: Pick<Project, "id" | "content">): ContentInfo | null {
	const [info, setInfo] = useState<ContentInfo | null>(null);
	const saved = JSON.stringify(project.content ?? null);
	useEffect(() => {
		void saved;
		api.content(project.id).then(setInfo, () => setInfo(null));
	}, [project.id, saved]);
	return info;
}

/** Opens the site's pages where authors edit them, in a new tab. */
export function EditContent(props: { link: ContentLink; iconOnly?: boolean; className?: string }) {
	const label = `Edit content in ${SHORT[props.link.source]}`;
	return (
		<a
			className={props.className ?? "btn btn-outline btn-sm"}
			href={props.link.url}
			target="_blank"
			rel="noreferrer"
			title={`${label}: ${props.link.url}`}
			aria-label={label}
		>
			<Icon name="pencil" size={14} />
			{!props.iconOnly && <> {label} ↗</>}
		</a>
	);
}

/**
 * Project settings: where authors edit the pages, found from the repository or
 * pasted. The link is saved with the rest by Save changes.
 */
export function ContentRows(props: {
	info: ContentInfo | null;
	value: ContentLink;
	onChange: (link: ContentLink) => void;
}) {
	const { info, value } = props;
	return (
		<>
			<Row label="Edited in" hint="Where authors edit this site's pages.">
				<fieldset className="seg">
					<legend className="sr-only">Where the content is edited</legend>
					{(["da", "ue"] as const).map((s) => (
						<button
							key={s}
							type="button"
							className={value.source === s ? "on" : ""}
							aria-pressed={value.source === s}
							onClick={() => props.onChange({ ...value, source: s })}
						>
							{LONG[s]}
						</button>
					))}
				</fieldset>
			</Row>
			<Row
				label="Content link"
				stacked
				hint="The studio links to it from the project and the review."
			>
				<textarea
					rows={1}
					className="mono content-link"
					aria-label="Content link"
					placeholder={
						value.source === "da"
							? "https://da.live/edit#/owner/site"
							: "https://experience.adobe.com/#/@org/aem/editor/canvas/…"
					}
					value={value.url}
					onChange={(e) => props.onChange({ ...value, url: e.target.value.replace(/\s+/g, "") })}
				/>
				{info && !info.saved && info.link && (
					<p className="muted small">
						<span className="ok-text">Found from the repository.</span> Change it here if it is
						wrong.
					</p>
				)}
				{info?.detected === "other" && !info.saved && (
					<p className="muted small">
						This site's content is in another place (its fstab.yaml), so there is no DA or Universal
						Editor link to find.
					</p>
				)}
				{value.source === "ue" && !value.url && (
					<p className="muted small">
						Paste the Universal Editor's address from your browser, with your AEM author in it.
					</p>
				)}
				{info?.warning && <p className="warn-text small">{info.warning}</p>}
			</Row>
		</>
	);
}
