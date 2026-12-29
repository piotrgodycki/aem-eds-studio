import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api, type StudioRelease } from "./api.js";
import { Icon } from "./Icon.js";
import { Markdown } from "./Markdown.js";

/** The CHANGELOG's group names, as the page says them. */
const GROUPS: Record<string, string> = { Added: "New" };

const HIGHLIGHTS = 3;

/** The first new things, or the first changes when a version only fixes. */
function highlights(releases: StudioRelease[]) {
	const groups = releases.flatMap((r) => r.groups);
	const added = groups.filter((g) => g.name === "Added");
	return (added.length ? added : groups).flatMap((g) => g.changes);
}

/**
 * After an update, a note in the side menu's foot with what is new. It stays, also
 * after a restart, until it is closed or the whole list was opened.
 */
export function WhatsNew() {
	const [news, setNews] = useState<{ version: string; releases: StudioRelease[] }>();
	const [open, setOpen] = useState(false);
	useEffect(() => {
		api.whatsNew().then(setNews, () => {});
	}, []);
	if (!news?.releases.length) return null;

	const read = () => void api.updateSettings({ seenVersion: news.version }).catch(() => {});
	const close = () => {
		setNews(undefined);
		read();
	};
	const openList = () => {
		setOpen(true);
		read();
	};
	const changes = highlights(news.releases);
	const all = news.releases.flatMap((r) => r.groups).flatMap((g) => g.changes).length;
	const more = all - Math.min(changes.length, HIGHLIGHTS);

	if (open) return <WhatsNewDialog {...news} onClose={() => setNews(undefined)} />;
	return (
		<div className="update-note whats-new" role="status">
			<button
				type="button"
				className="update-note-close"
				aria-label="Close"
				title="Close"
				onClick={close}
			>
				<Icon name="close" size={14} />
			</button>
			<strong>Updated to {news.version}</strong>
			<ul>
				{changes.slice(0, HIGHLIGHTS).map((c) => (
					<li key={c.title}>
						<Markdown text={c.title} />
					</li>
				))}
			</ul>
			<div className="update-note-foot">
				<button type="button" className="btn btn-accent btn-sm" onClick={openList}>
					See what's new
				</button>
				{more > 0 && <span className="muted small">{more} more</span>}
			</div>
		</div>
	);
}

/** Every change since the version used before, each with its details folded. */
function WhatsNewDialog(props: {
	version: string;
	releases: StudioRelease[];
	onClose: () => void;
}) {
	const { version, releases, onClose } = props;
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	return createPortal(
		<div className="dialog-backdrop">
			<dialog
				open
				className="dialog panel news"
				aria-modal="true"
				aria-labelledby="whats-new-title"
			>
				<h2 id="whats-new-title">What's new in {version}</h2>
				<div className="news-list">
					{releases.map((r) => (
						<section key={r.version}>
							{releases.length > 1 && <h3>{r.version}</h3>}
							{r.groups.map((g) => (
								<div key={g.name}>
									<h4 className="eyebrow">{GROUPS[g.name] ?? g.name}</h4>
									{g.changes.map((c) =>
										c.details ? (
											<details key={c.title}>
												<summary>
													<Markdown text={c.title} />
													<Icon name="chevron" size={14} />
												</summary>
												<Markdown text={c.details} />
											</details>
										) : (
											<div key={c.title} className="news-line">
												<Markdown text={c.title} />
											</div>
										),
									)}
								</div>
							))}
						</section>
					))}
				</div>
				<div className="row setup-foot">
					<a
						className="small"
						href={`https://github.com/piotrgodycki/aem-eds-studio/releases/tag/v${version}`}
						target="_blank"
						rel="noreferrer"
					>
						Release on GitHub
					</a>
					<button type="button" className="btn btn-accent push-right" onClick={onClose}>
						Done
					</button>
				</div>
			</dialog>
		</div>,
		document.body,
	);
}
