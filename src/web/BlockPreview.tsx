import { useEffect, useRef, useState } from "react";
import type { BlockGallery, PickedElement } from "./api.js";
import { useStored } from "./DraftView.js";
import { DEFAULT_DEVICE, DEVICES, type DeviceKind, KINDS } from "./devices.js";
import { Icon } from "./Icon.js";
import { PickBox } from "./PickBox.js";
import { usePhone } from "./phone.js";

type GalleryBlock = BlockGallery["blocks"][number];

/** What the kit's frame says about its block once the block's script has run. */
interface FrameState {
	state: "loading" | "ready" | "empty" | "failed";
	error?: string;
}

/** Phones are drawn smaller, so three variants fit side by side. */
const PHONE_SCALE = 0.68;
/** A block's height until its frame reports it, and the most a runaway one gets. */
const FIRST_HEIGHT = 320;
const MAX_HEIGHT = 20000;
/** How high each device's screen is, for a block sized in vh. */
const SCREEN_HEIGHT: Record<DeviceKind, number> = { desktop: 1080, tablet: 1024, mobile: 844 };

/** The dropdown's choice of every variant, which no class name can be. */
const ALL = "*";

/** A block in every variant, or one of them, at a device's width. */
export function BlockPreview(props: {
	projectId: string;
	gallery: BlockGallery;
	block: GalleryBlock;
	/** A page of the site that has the block. */
	page: string | null;
}) {
	const { gallery, block } = props;
	const phone = usePhone();
	const [picked, setPicked] = useStored<DeviceKind>(
		"studio.blockDevice",
		"desktop",
		KINDS.map((k) => k.id),
	);
	/** The variant shown alone: "" is the default one, null shows them all. */
	const [only, setOnly] = useState<string | null>(null);
	const [frame, setFrame] = useState<FrameState>({ state: "loading" });
	const [picking, setPicking] = useState(false);
	/** The element Select picked, and the variant it is in. */
	const [element, setElement] = useState<(PickedElement & { variant: string }) | null>(null);
	const kind = phone ? "mobile" : picked;
	const device = DEVICES[kind].find((d) => d.name === DEFAULT_DEVICE[kind]) ?? DEVICES[kind][0];
	const { width } = device;

	const variants = ["", ...block.variants];
	const shown = only === null ? variants : [only];
	const base = gallery.url.replace(/\/$/, "") + block.frame;
	const problem = problemOf(block, frame);
	const note = footNote(block);
	const widest = width * (kind === "mobile" && shown.length > 1 && !phone ? PHONE_SCALE : 1);

	return (
		<>
			{!block.needs && (
				<div className="block-bar">
					{block.variants.length > 0 && (
						<select
							aria-label="Variant"
							value={only ?? ALL}
							onChange={(e) => {
								setOnly(e.target.value === ALL ? null : e.target.value);
								setElement(null);
							}}
						>
							<option value={ALL}>All variants</option>
							{variants.map((v) => (
								<option key={v} value={v}>
									{v || "Default"}
								</option>
							))}
						</select>
					)}
					{!problem && (
						<button
							type="button"
							className={`btn btn-sm ${picking ? "btn-accent" : "btn-outline"}`}
							aria-pressed={picking}
							title="Click an element to inspect or report it"
							onClick={() => {
								setPicking(!picking);
								setElement(null);
							}}
						>
							<Icon name="pointer" size={14} /> Select
						</button>
					)}
					{!phone && (
						<fieldset className="device-switch">
							<legend className="sr-only">Device</legend>
							{KINDS.map((k) => (
								<button
									key={k.id}
									type="button"
									aria-pressed={kind === k.id}
									className={kind === k.id ? "on" : ""}
									onClick={() => {
										setPicked(k.id);
										setElement(null);
									}}
								>
									<Icon name={k.icon} size={14} /> {k.label}
								</button>
							))}
						</fieldset>
					)}
				</div>
			)}
			<div className="block-stage">
				{problem && <Problem {...problem} page={props.page} />}
				{/* Hidden, not removed: an edit that fixes the block reloads its frame. */}
				{!block.needs && (
					<div className={`block-frames block-frames-${kind}`} hidden={!!problem}>
						{shown.map((v, i) => (
							<figure key={v || "default"} style={{ width: `min(100%, ${widest}px)` }}>
								{block.variants.length > 0 && <figcaption>{v || "Default"}</figcaption>}
								<VariantFrame
									src={v ? `${base}/${encodeURIComponent(v)}` : base}
									title={`${block.name}${v && `, ${v}`}`}
									width={width}
									screenHeight={SCREEN_HEIGHT[kind]}
									picking={picking}
									onPicked={(el) =>
										setElement({ ...el, variant: v, width, device: `${device.name} · ${width}px` })
									}
									onState={i === 0 ? setFrame : undefined}
								/>
							</figure>
						))}
					</div>
				)}
			</div>
			{element && !problem && (
				<PickBox
					key={`${element.variant} ${element.selector}`}
					id={props.projectId}
					on={{ kind: "blocks", name: block.name, variant: element.variant || undefined }}
					element={element}
					onCancel={() => setElement(null)}
				/>
			)}
			{!problem && !element && note && <p className="block-foot muted small">{note}</p>}
		</>
	);
}

/** The site's page the header or the footer shows. */
const SITE_PAGE: Record<string, string> = { header: "/nav", footer: "/footer" };

/** Where the preview's content comes from, when the block has none of its own. */
function footNote(block: GalleryBlock): string | null {
	const page = SITE_PAGE[block.name];
	if (page) return `From the site's ${page} page. If it can't be read, a stand-in shows.`;
	return block.sample ? "Sample text. A missing picture shows the site's placeholder." : null;
}

interface ProblemText {
	title: string;
	text: string;
	detail?: string;
}

/** Why the block shows nothing, in words, or null when it can be shown. */
function problemOf(block: GalleryBlock, frame: FrameState): ProblemText | null {
	if (block.needs === "store")
		return {
			title: "This block needs the store's data",
			text: "It needs data from the shop. See it on a page of the site.",
		};
	if (frame.state === "failed")
		return {
			title: "The block's script stopped",
			text: "It may need data the preview doesn't have.",
			detail: frame.error,
		};
	if (frame.state === "empty")
		return {
			title: "The block shows nothing here",
			text: "It ran but showed nothing. It may wait for data from another service.",
		};
	return null;
}

function Problem(props: ProblemText & { page: string | null }) {
	return (
		<div className="block-problem">
			<h3>{props.title}</h3>
			<p>{props.text}</p>
			{props.detail && <code>{props.detail}</code>}
			{props.page && (
				<a className="btn btn-outline btn-sm" href={props.page} target="_blank" rel="noreferrer">
					<Icon name="external" size={13} /> Open a page with it
				</a>
			)}
		</div>
	);
}

/** One variant in its frame, as wide as the device and as tall as the block, scaled to its room. */
function VariantFrame(props: {
	src: string;
	title: string;
	/** The device's width; the frame is scaled down when it has less room. */
	width: number;
	screenHeight: number;
	/** Select mode: hovering outlines elements, a click picks one. */
	picking: boolean;
	onPicked: (element: Pick<PickedElement, "selector" | "text" | "style">) => void;
	onState?: (state: FrameState) => void;
}) {
	const { width } = props;
	const box = useRef<HTMLDivElement>(null);
	const frame = useRef<HTMLIFrameElement>(null);
	const [room, setRoom] = useState(0);
	const [height, setHeight] = useState(FIRST_HEIGHT);
	useEffect(() => {
		const el = box.current;
		if (!el) return;
		const watch = new ResizeObserver(([e]) => setRoom(e.contentRect.width));
		watch.observe(el);
		return () => watch.disconnect();
	}, []);
	const latest = useRef(props);
	latest.current = props;
	useEffect(() => {
		const onMessage = (e: MessageEvent) => {
			if (e.source !== frame.current?.contentWindow) return;
			if (e.data?.type === "eds-picked" && typeof e.data.selector === "string") {
				const { selector, text, style } = e.data;
				latest.current.onPicked({ selector, text: text ?? "", style });
			}
			if (e.data?.type !== "eds-preview-size") return;
			const { height, state, error } = e.data as FrameState & { height: number };
			if (height > 0) setHeight(Math.min(height, MAX_HEIGHT));
			latest.current.onState?.({ state, error });
		};
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, []);
	// Told again whenever the frame reloads after an edit.
	const { picking, screenHeight } = props;
	const [loaded, setLoaded] = useState(0);
	useEffect(() => {
		if (loaded)
			frame.current?.contentWindow?.postMessage(
				{ type: "eds-viewport", height: screenHeight },
				"*",
			);
	}, [screenHeight, loaded]);
	useEffect(() => {
		if (loaded) frame.current?.contentWindow?.postMessage({ type: "eds-pick", on: picking }, "*");
	}, [picking, loaded]);
	const scale = Math.min(1, room / width);
	return (
		<div className="block-frame" ref={box} style={{ height: height * scale }}>
			<iframe
				ref={frame}
				src={props.src}
				title={props.title}
				onLoad={() => setLoaded((n) => n + 1)}
				style={{ width, height, transform: `scale(${scale})` }}
			/>
		</div>
	);
}
