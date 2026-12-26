import qrcode from "qrcode-generator";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, type Device, type NetworkAccess, type Tailscale } from "./api.js";
import { confirmAction } from "./Confirm.js";
import { deviceName } from "./deviceName.js";
import { Icon, Lockup } from "./Icon.js";
import { href } from "./router.js";

/**
 * Reaching the studio from a phone or another computer (STUDIO-135): the
 * computer turns Network access on and shows a one-time QR code; the other
 * device opens it and pairs. Settings and sign-ins stay on the computer.
 */

/** The paired device the page runs on, or null on the computer itself. */
export const PairedDevice = createContext<Device | null>(null);
/** On a paired device, what only the computer may do is left out of the page. */
export const useOnComputer = () => useContext(PairedDevice) === null;

/** A QR code drawn as SVG squares, so no image or HTML string goes into the page. */
function QrCode(props: { text: string; size?: number }) {
	const qr = qrcode(0, "M");
	qr.addData(props.text);
	qr.make();
	const n = qr.getModuleCount();
	const cells: string[] = [];
	for (let r = 0; r < n; r++)
		for (let c = 0; c < n; c++) if (qr.isDark(r, c)) cells.push(`M${c} ${r}h1v1h-1z`);
	return (
		<svg
			className="qr"
			viewBox={`-2 -2 ${n + 4} ${n + 4}`}
			width={props.size ?? 200}
			height={props.size ?? 200}
			role="img"
			aria-label="QR code with the pairing link"
		>
			<rect x="-2" y="-2" width={n + 4} height={n + 4} fill="#fff" />
			<path d={cells.join("")} fill="#0d0d0c" />
		</svg>
	);
}

/** Tailscale gives each device an address in 100.64.0.0/10. */
const isTailnet = (address: string) => {
	const [a, b] = address.split(".").map(Number);
	return a === 100 && b >= 64 && b < 128;
};
const addressOf = (link: string) => new URL(link).hostname;

function timeLeft(until: string, now: number): string {
	const s = Math.max(0, Math.round((Date.parse(until) - now) / 1000));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The one-time code for a new device: a QR code per address, and how long it still works. */
function PairCode(props: { onDone: () => void }) {
	const [code, setCode] = useState<{ expiresAt: string; links: string[] } | null>(null);
	const [pick, setPick] = useState(0);
	const [now, setNow] = useState(Date.now());
	const [error, setError] = useState("");
	const fresh = useCallback(() => {
		setError("");
		api.pairCode().then(setCode, (e: Error) => setError(e.message));
	}, []);
	useEffect(fresh, [fresh]);
	useEffect(() => {
		const t = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(t);
	}, []);

	if (error) return <p className="error small">{error}</p>;
	if (!code) return <p className="muted small">Making a code…</p>;
	if (!code.links.length)
		return (
			<p className="muted small">
				Other devices can't reach this computer. Connect it to Wi-Fi or Tailscale and try again.
			</p>
		);
	const link = code.links[Math.min(pick, code.links.length - 1)];
	const expired = Date.parse(code.expiresAt) <= now;
	return (
		<div className="pair-code">
			<div className={`qr-frame${expired ? " expired" : ""}`}>
				<QrCode text={link} />
				{expired && (
					<button type="button" className="btn btn-accent btn-sm" onClick={fresh}>
						New code
					</button>
				)}
			</div>
			<div className="stack pair-steps">
				<strong>Scan it with the other device</strong>
				<span className="muted small">
					Or open the link there. It works once,{" "}
					{expired ? "and has expired" : `for ${timeLeft(code.expiresAt, now)} more`}. Show it only
					to your own devices.
				</span>
				{code.links.length > 1 && (
					<div className="row pair-addresses">
						{code.links.map((l, i) => (
							<button
								key={l}
								type="button"
								aria-pressed={i === pick}
								className={`chip${i === pick ? " on" : ""}`}
								title={addressOf(l)}
								onClick={() => setPick(i)}
							>
								{l.startsWith("https:")
									? "Tailscale HTTPS"
									: isTailnet(addressOf(l))
										? "Tailscale"
										: "Wi-Fi"}
							</button>
						))}
					</div>
				)}
				<code className="pair-link">{link}</code>
				<div className="row">
					<button
						type="button"
						className="btn btn-outline btn-sm"
						onClick={() => void navigator.clipboard?.writeText(link)}
					>
						Copy link
					</button>
					<button type="button" className="btn btn-ghost btn-sm" onClick={props.onDone}>
						Done
					</button>
				</div>
			</div>
		</div>
	);
}

function DeviceRow(props: { device: Device; onRevoke: () => void }) {
	const { device } = props;
	const seen = device.lastSeenAt ?? device.pairedAt;
	return (
		<li className="device-row">
			<Icon name="tablet" size={16} />
			<span className="stack">
				<strong>{device.name}</strong>
				<span className="muted small">
					Paired {new Date(device.pairedAt).toLocaleDateString()} · last seen{" "}
					{new Date(seen).toLocaleString()}
				</span>
			</span>
			<button
				type="button"
				className="btn btn-ghost btn-danger btn-sm push-right"
				onClick={async () => {
					const ok = await confirmAction({
						title: "Revoke this device?",
						item: device.name,
						detail: "It loses access at once. You can pair it again.",
						action: "Revoke",
						icon: "stop",
					});
					if (ok) props.onRevoke();
				}}
			>
				Revoke
			</button>
		</li>
	);
}

/**
 * HTTPS through Tailscale: with it on the computer and the phone, the phone
 * reaches the studio from anywhere at https://<machine>.<tailnet>.ts.net.
 */
function TailscaleRow(props: { tailscale: Tailscale; onChange: () => void }) {
	const { tailscale } = props;
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const flip = async () => {
		setBusy(true);
		setError("");
		try {
			await api.setTailscale(!tailscale.serving);
			props.onChange();
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};
	return (
		<div className="tailscale-row">
			<span className="stack">
				<strong>Tailscale HTTPS</strong>
				<span className="muted small">
					{!tailscale.running ? (
						<>
							With{" "}
							<a href="https://tailscale.com/download" target="_blank" rel="noreferrer">
								Tailscale
							</a>{" "}
							on both devices, the phone reaches the studio from anywhere.
						</>
					) : !tailscale.httpsName ? (
						"Turn on HTTPS certificates in the Tailscale admin console → DNS, then come back."
					) : tailscale.serving ? (
						<>
							On: <code>https://{tailscale.httpsName}</code>
						</>
					) : (
						<>
							Serve the studio at <code>https://{tailscale.httpsName}</code>. Runs{" "}
							<code>tailscale serve</code> on this computer.
						</>
					)}
				</span>
				{error && <span className="error small">{error}</span>}
			</span>
			{tailscale.running && tailscale.httpsName && (
				<button
					type="button"
					className="btn btn-outline btn-sm"
					disabled={busy}
					onClick={() => void flip()}
				>
					{busy && <span className="spinner" aria-hidden="true" />}
					{tailscale.serving ? "Turn off" : "Turn on"}
				</button>
			)}
		</div>
	);
}

/** Settings → Network access, on the computer: the switch, pairing and the paired devices. */
export function NetworkSection(props: { on: boolean }) {
	const [state, setState] = useState<NetworkAccess | null>(null);
	const [pairing, setPairing] = useState(false);
	const load = useCallback(() => api.network().then(setState, () => {}), []);
	useEffect(() => {
		void load();
	}, [load]);

	return (
		<>
			{props.on && state && (
				<>
					<p className="muted small">
						Listening on port {state.port}
						{state.addresses.length ? ` at ${state.addresses.join(", ")}` : ""}. Only paired devices
						get in. They can read, chat and work on drafts. Settings, sign-ins and Accept stay on
						this computer.
					</p>
					<TailscaleRow tailscale={state.tailscale} onChange={() => void load()} />
					{pairing ? (
						<PairCode
							onDone={() => {
								setPairing(false);
								void load();
							}}
						/>
					) : (
						<div className="row">
							<button
								type="button"
								className="btn btn-outline btn-sm"
								onClick={() => setPairing(true)}
							>
								<Icon name="plus" size={14} /> Pair a device
							</button>
						</div>
					)}
				</>
			)}
			{state && state.devices.length > 0 && (
				<ul className="device-list" aria-label="Paired devices">
					{state.devices.map((d) => (
						<DeviceRow
							key={d.id}
							device={d}
							onRevoke={() => void api.revokeDevice(d.id).then(load)}
						/>
					))}
				</ul>
			)}
		</>
	);
}

/** The model, where the browser shares it (User-Agent Client Hints; Chrome and Edge on Android). */
async function deviceModel(): Promise<string | undefined> {
	const hints = (
		navigator as Navigator & {
			userAgentData?: { getHighEntropyValues: (h: string[]) => Promise<{ model?: string }> };
		}
	).userAgentData;
	try {
		return (await hints?.getHighEntropyValues(["model"]))?.model || undefined;
	} catch {
		return undefined;
	}
}

function PairShell(props: { children: React.ReactNode }) {
	return (
		<main className="pair-screen">
			<div className="panel pair-panel">
				<Lockup href={href.projects()} />
				{props.children}
			</div>
		</main>
	);
}

/** On the other device: the page the QR code opens, which pairs it. */
export function PairScreen(props: { code: string }) {
	const touch = navigator.maxTouchPoints > 1;
	const [name, setName] = useState(() => deviceName(navigator.userAgent, touch));
	const [edited, setEdited] = useState(false);
	// The model arrives a moment later, where the browser shares it; a name typed meanwhile stays.
	useEffect(() => {
		void deviceModel().then((model) => {
			if (model && !edited) setName(deviceName(navigator.userAgent, touch, model));
		});
	}, [edited, touch]);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const pair = async () => {
		setBusy(true);
		setError("");
		try {
			await api.pair(props.code, name);
			// A fresh start, so every part of the page loads as the paired device.
			location.replace(`${location.pathname}${href.projects()}`);
			location.reload();
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	};
	return (
		<PairShell>
			<h1 className="pair-title">Pair this device</h1>
			<p className="muted">
				Chat and review drafts from here. Settings and sign-ins stay on your computer.
			</p>
			<label className="field">
				<span>Device name</span>
				<input
					value={name}
					maxLength={60}
					onChange={(e) => {
						setEdited(true);
						setName(e.target.value);
					}}
				/>
			</label>
			<button
				type="button"
				className="btn btn-accent"
				disabled={busy || !name.trim()}
				onClick={() => void pair()}
			>
				{busy ? <span className="spinner spinner-ink" aria-hidden="true" /> : null} Pair
			</button>
			{error && (
				<p className="msg-error small">
					{error} Make a new code in Settings → Network access on the computer.
				</p>
			)}
		</PairShell>
	);
}

/** On a device that isn't paired (or was revoked): how to pair it. */
export function Unpaired() {
	return (
		<PairShell>
			<h1 className="pair-title">This device isn't paired</h1>
			<ol className="pair-how">
				<li>On the studio's computer, open Settings.</li>
				<li>
					Under <strong>Network access</strong>, choose <strong>Pair a device</strong>.
				</li>
				<li>Scan the QR code or open its link here.</li>
			</ol>
		</PairShell>
	);
}

/** A browser on the studio's computer without its key: a used link, or a studio started again. */
export function Locked() {
	return (
		<PairShell>
			<h1 className="pair-title">Open the studio from its link</h1>
			<p>
				The link is in the terminal where the studio was started. It works once, so start the studio
				again for a new one.
			</p>
		</PairShell>
	);
}
