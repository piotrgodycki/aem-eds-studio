import { type ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./Icon.js";

/** One entry of a settings window's menu. */
export interface SettingsSection<Id extends string> {
	id: Id;
	label: string;
	icon: IconName;
	/** Things waiting there, shown as a red count. */
	count?: number;
	/** Starts the menu's second group, under a line. */
	divided?: boolean;
	/** Red, for what can't be taken back. */
	danger?: boolean;
}

/**
 * The window both Settings and Project settings open in: a title, a menu on
 * the left (a strip of tabs on a phone) and one pane at a time. Escape and the
 * corner button close it.
 */
export function SettingsShell<Id extends string>(props: {
	eyebrow: string;
	title: string;
	sections: SettingsSection<Id>[];
	active: Id;
	onSelect: (id: Id) => void;
	onClose: () => void;
	/** A bar under the pane, e.g. the changes waiting to be saved. */
	foot?: ReactNode;
	children: ReactNode;
}) {
	const { onClose } = props;
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	return createPortal(
		<div className="dialog-backdrop">
			<dialog open className="dialog panel set" aria-modal="true" aria-labelledby="set-title">
				<header className="set-head">
					<div>
						<span className="eyebrow">
							<Icon name="settings" size={13} /> {props.eyebrow}
						</span>
						<h2 id="set-title">{props.title}</h2>
					</div>
					<button type="button" className="icon-btn" title="Close" onClick={onClose}>
						<Icon name="close" size={16} label="Close" />
					</button>
				</header>
				<div className="set-body">
					{props.sections.length > 1 && (
						<nav className="set-nav" aria-label={props.eyebrow}>
							{props.sections.map((s) => (
								<button
									key={s.id}
									type="button"
									aria-current={s.id === props.active ? "page" : undefined}
									className={[
										s.id === props.active ? "on" : "",
										s.divided ? "divided" : "",
										s.danger ? "danger" : "",
									].join(" ")}
									onClick={() => props.onSelect(s.id)}
								>
									<Icon name={s.icon} size={15} />
									{s.label}
									{!!s.count && <span className="side-count bad">{s.count}</span>}
								</button>
							))}
						</nav>
					)}
					<div className="set-pane">{props.children}</div>
				</div>
				{props.foot}
			</dialog>
		</div>,
		document.body,
	);
}

/** A pane's heading. `lead` is only for what its rows don't say. */
export function PaneHead(props: { title: string; lead?: string }) {
	return (
		<header className="set-pane-head">
			<h3>{props.title}</h3>
			{props.lead && <p className="muted small">{props.lead}</p>}
		</header>
	);
}

/** A card of settings that belong together, with an optional small title above it. */
export function Group(props: { title?: string; danger?: boolean; children: ReactNode }) {
	return (
		<section className="set-group-wrap">
			{props.title && <h4 className="set-group-title">{props.title}</h4>}
			<div className={`set-group${props.danger ? " danger" : ""}`}>{props.children}</div>
		</section>
	);
}

/**
 * One setting: its name and what it does on the left, the control on the right.
 * `stacked` puts the control under the text, for a wide field or a list.
 */
export function Row(props: {
	label: string;
	hint?: ReactNode;
	stacked?: boolean;
	children?: ReactNode;
}) {
	return (
		<div className={`set-row${props.stacked ? " stacked" : ""}`}>
			<div className="set-text">
				<strong>{props.label}</strong>
				{props.hint && <span className="muted small">{props.hint}</span>}
			</div>
			{props.children && <div className="set-control">{props.children}</div>}
		</div>
	);
}

/** A row with an on/off switch. */
export function SwitchRow(props: {
	label: string;
	hint: string;
	on: boolean;
	onChange: (on: boolean) => void;
}) {
	return (
		<Row label={props.label} hint={props.hint}>
			<button
				type="button"
				role="switch"
				aria-checked={props.on}
				aria-label={props.label}
				className={`switch ${props.on ? "on" : ""}`}
				onClick={() => props.onChange(!props.on)}
			>
				<span />
			</button>
		</Row>
	);
}

/** A connection's state as a dot and a few words. */
export function State(props: { ok: boolean; children: ReactNode }) {
	return (
		<span className={`set-state${props.ok ? " ok" : ""}`}>
			<i aria-hidden="true" />
			{props.children}
		</span>
	);
}
