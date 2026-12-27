import { useEffect, useRef, useState } from "react";
import { api, type NewPage, type Project, type TemplateSpec } from "./api.js";
import { useContent } from "./ContentLink.js";
import { startMessage } from "./chatAttachments.js";
import { Icon } from "./Icon.js";
import { pageAddress, slug } from "./pageAddress.js";
import { href } from "./router.js";
import { TemplateDialog } from "./TemplateTeam.js";

/**
 * Starts a page from a template: its title, folder and description, then the
 * page saved in Document Authoring and previewed, with where to go next.
 */
export function NewPageDialog(props: {
	project: Project;
	template: TemplateSpec;
	onClose: () => void;
}) {
	const { project, template } = props;
	const content = useContent(project);
	const [title, setTitle] = useState("");
	const [folder, setFolder] = useState("/");
	const [description, setDescription] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [page, setPage] = useState<NewPage | null>(null);
	const [picture] = useState(() => api.templatePicture(project.id, template.name, Date.now()));
	const first = useRef<HTMLInputElement>(null);
	useEffect(() => first.current?.focus(), []);
	const address = pageAddress(folder, title);
	const inAem = (content?.link?.source ?? content?.detected) === "ue";

	const create = async () => {
		setBusy(true);
		setError("");
		try {
			setPage(await api.newPage(project.id, template.name, { path: address, title, description }));
		} catch (e) {
			setError((e as Error).message);
		}
		setBusy(false);
	};
	const fillIn = () => {
		const about = [title, description]
			.map((t) => t.trim().replace(/\.$/, ""))
			.filter(Boolean)
			.join(": ");
		startMessage(project.id, `Fill in the new page ${address}. It is about ${about}. `);
		location.hash = href.project(project.id);
	};

	return (
		<TemplateDialog
			title={page ? "The page is ready to edit" : "New page"}
			wide
			onClose={props.onClose}
		>
			<form
				className="new-page"
				onSubmit={(e) => {
					e.preventDefault();
					void create();
				}}
			>
				<div className="new-page-picture">
					<img src={picture} alt="" />
					<span className="muted small">From {template.title}</span>
				</div>
				<div className="new-page-form">
					{page ? (
						<>
							<strong>{title}</strong>
							<span className="mono small muted">{page.path}</span>
							<ul className="new-page-done small">
								<li>
									<Icon name="check" size={14} /> Saved in Document Authoring
								</li>
								<li className={page.preview ? "" : "muted"}>
									{page.preview ? (
										<>
											<Icon name="check" size={14} /> Previewed on aem.page
										</>
									) : (
										<>
											<span className="share-dot" /> The preview didn't run, so preview it in DA
										</>
									)}
								</li>
								<li className="muted">
									<span className="share-dot" /> Not published yet
								</li>
							</ul>
							<div className="new-page-next">
								<button type="button" className="btn btn-accent btn-sm" onClick={fillIn}>
									<Icon name="chat" size={14} /> Fill it in with the agent
								</button>
								<a
									className="btn btn-outline btn-sm"
									href={page.editor}
									target="_blank"
									rel="noreferrer"
								>
									<Icon name="pencil" size={14} /> Edit in DA ↗
								</a>
								{page.preview && (
									<a
										className="btn btn-outline btn-sm"
										href={page.preview}
										target="_blank"
										rel="noreferrer"
									>
										<Icon name="eye" size={14} /> Preview ↗
									</a>
								)}
							</div>
						</>
					) : inAem ? (
						<p className="muted small">
							This site's pages are in AEM. Starting one from a template works with Document
							Authoring for now.
						</p>
					) : (
						<>
							<label className="small">
								<span className="muted">Title</span>
								<input
									ref={first}
									value={title}
									placeholder="Summer sale"
									maxLength={200}
									onChange={(e) => setTitle(e.target.value)}
								/>
							</label>
							<label className="small">
								<span className="muted">Folder</span>
								<input
									className="mono"
									value={folder}
									placeholder="/campaigns"
									onChange={(e) => setFolder(e.target.value)}
								/>
							</label>
							<label className="small">
								<span className="muted">Description, for search results</span>
								<input
									value={description}
									maxLength={500}
									onChange={(e) => setDescription(e.target.value)}
								/>
							</label>
							<p className={error ? "error small" : "muted small"}>
								{error ||
									(slug(title)
										? `Creates ${address} in Document Authoring. It isn't published.`
										: "Saved in Document Authoring, and not published.")}
							</p>
						</>
					)}
				</div>
				<div className="row template-name-actions share-actions">
					<button type="button" className="btn btn-ghost" onClick={props.onClose}>
						{page || inAem ? "Close" : "Cancel"}
					</button>
					{!page && !inAem && (
						<button type="submit" className="btn btn-accent" disabled={busy || !slug(title)}>
							{busy ? "Creating…" : "Create the page"}
						</button>
					)}
				</div>
			</form>
		</TemplateDialog>
	);
}
