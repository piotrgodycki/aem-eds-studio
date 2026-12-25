import { useEffect, useRef, useState } from "react";
import type { BlockGallery } from "./api.js";
import { useStored } from "./DraftView.js";
import { DEFAULT_DEVICE, DEVICES, type DeviceKind, KINDS } from "./devices.js";
import { Icon } from "./Icon.js";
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
const MAX_HEIGHT = 4000;

/** A block in every variant, or one of them, at a device's width. */
export function BlockPreview(props: {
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
	const kind = phone ? "mobile" : picked;
	const width = DEVICES[kind].find((d) => d.name === DEFAULT_DEVICE[kind])?.width ?? 1280;

	const variants = ["", ...block.variants];
	const shown = only === null ? variants : [only];
	const base = gallery.url.replace(/\/$/, "") + block.frame;
	const problem = problemOf(block, frame);
	const widest = width * (kind === "mobile" && shown.length > 1 && !phone ? PHONE_SCALE : 1);

	return (
		<>
			{!block.needs && (
				<div className="block-bar">
					{block.variants.length > 0 && (
						<fieldset className="seg">
							<legend className="sr-only">Variant</legend>
							{[null, ...variants].map((v) => (
								<button
									key={v ?? "all"}
									type="button"
									aria-pressed={only === v}
									className={only === v ? "on" : ""}
									onClick={() => setOnly(v)}
								>
									{v === null ? "All" : v || "Default"}
								</button>
							))}
						</fieldset>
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
									onClick={() => setPicked(k.id)}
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
									onState={i === 0 ? setFrame : undefined}
								/>
							</figure>
						))}
					</div>
				)}
			</div>
			{!problem && block.sample && (
				<p className="block-foot muted small">
					Sample text. A missing picture shows the site's placeholder.
				</p>
			)}
		</>
	);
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
			text: "It asks the shop what to show, and the preview has no shop to ask. See it on a page of the site.",
		};
	if (block.needs === "page")
		return {
			title: `The ${block.name} belongs to the whole page`,
			text: "It is built from its own document on the site, so it can't be shown alone. Every page has it.",
		};
	if (frame.state === "failed")
		return {
			title: "The block's script stopped",
			text: "It may need content or data the preview doesn't have.",
			detail: frame.error,
		};
	if (frame.state === "empty")
		return {
			title: "The block shows nothing here",
			text: "It ran, but left no text or picture. It may wait for data from another service.",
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
	const onState = useRef(props.onState);
	onState.current = props.onState;
	useEffect(() => {
		const onMessage = (e: MessageEvent) => {
			if (e.source !== frame.current?.contentWindow || e.data?.type !== "eds-preview-size") return;
			const { height, state, error } = e.data as FrameState & { height: number };
			if (height > 0) setHeight(Math.min(height, MAX_HEIGHT));
			onState.current?.({ state, error });
		};
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, []);
	const scale = Math.min(1, room / width);
	return (
		<div className="block-frame" ref={box} style={{ height: height * scale }}>
			<iframe
				ref={frame}
				src={props.src}
				title={props.title}
				style={{ width, height, transform: `scale(${scale})` }}
			/>
		</div>
	);
}
