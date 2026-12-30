import { type ReactNode, useCallback, useEffect, useState } from "react";
import { api, type FigmaStatus } from "./api.js";
import { Icon } from "./Icon.js";
import { Row, State } from "./SettingsShell.js";

type Run = (action: () => Promise<FigmaStatus>) => Promise<FigmaStatus | null>;

/**
 * The person's access to Figma: a sign-in through their team's own Figma app,
 * or a personal token. What is saved never comes back to the page.
 */
export function FigmaAccount(props: { onLoaded: () => void }) {
	const { onLoaded } = props;
	const [status, setStatus] = useState<FigmaStatus | null>(null);
	const [form, setForm] = useState<"app" | "token" | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const run: Run = useCallback(async (action) => {
		setBusy(true);
		setError("");
		try {
			const next = await action();
			setStatus(next);
			setForm(null);
			return next;
		} catch (e) {
			setError((e as Error).message);
			return null;
		} finally {
			setBusy(false);
		}
	}, []);
	useEffect(() => void run(api.figma), [run]);
	const loaded = status !== null;
	useEffect(() => {
		if (loaded) onLoaded();
	}, [loaded, onLoaded]);
	const waiting = !!status?.waiting;
	useEffect(() => {
		if (!waiting) return;
		const t = setInterval(() => api.figma().then(setStatus, () => {}), 1500);
		return () => clearInterval(t);
	}, [waiting]);

	if (!status) return <Row label="Account" hint={error || "Checking…"} />;
	const problem = error || status.error;
	if (!status.canSave) return <Account status={status} problem={problem} />;

	const connected = status.account !== null;
	const showApp = form === "app" || (form === null && !status.app && !connected);
	if (form === "token")
		return <TokenForm busy={busy} problem={problem} run={run} onCancel={() => setForm(null)} />;

	const connect = async () => {
		const next = await run(api.connectFigma);
		if (next?.waiting) window.open(next.waiting, "_blank", "noreferrer");
	};
	return (
		<>
			{!showApp && (
				<Account status={status} problem={problem}>
					{connected || waiting ? (
						<button
							type="button"
							className="btn btn-outline btn-sm"
							disabled={busy}
							onClick={() => void run(api.disconnectFigma)}
						>
							{waiting ? "Cancel" : "Disconnect"}
						</button>
					) : (
						<button
							type="button"
							className="btn btn-accent btn-sm"
							disabled={busy}
							onClick={() => void connect()}
						>
							Connect Figma
						</button>
					)}
				</Account>
			)}
			{showApp ? (
				<AppForm
					status={status}
					busy={busy}
					problem={problem}
					run={run}
					onCancel={form === "app" ? () => setForm(null) : undefined}
				/>
			) : (
				status.app && (
					<Row
						label="Your team's Figma app"
						hint="Client ID and secret saved in the system keychain."
					>
						<button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm("app")}>
							Change
						</button>
					</Row>
				)
			)}
			{!connected && !waiting && (
				<Row
					label="Can't use a Figma app?"
					hint="A personal token works too. You renew it by hand."
				>
					<button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm("token")}>
						Use a token instead
					</button>
				</Row>
			)}
		</>
	);
}

function describe(s: FigmaStatus): { state: string; hint: ReactNode } {
	if (s.waiting)
		return {
			state: "Waiting for the sign-in",
			hint: (
				<>
					Finish on Figma's page in your browser.{" "}
					<a href={s.waiting} target="_blank" rel="noreferrer">
						Open it again
					</a>
				</>
			),
		};
	if (s.account === "sign-in")
		return {
			state: "Connected",
			hint: "Figma designs are read through REST. Access renews by itself.",
		};
	if (s.account === "token")
		return { state: "Connected with a token", hint: "Figma designs are read through REST." };
	if (s.env)
		return { state: "Set through FIGMA_TOKEN", hint: "Figma designs are read through REST." };
	return {
		state: "Not connected",
		hint: s.canSave
			? "Figma opens in your browser and asks if the studio may read your files."
			: "To connect Figma, use the desktop app or start the studio with FIGMA_TOKEN set.",
	};
}

function Account(props: { status: FigmaStatus; problem?: string; children?: ReactNode }) {
	const { state, hint } = describe(props.status);
	const ok = !props.status.waiting && (props.status.account !== null || props.status.env);
	return (
		<Row
			label="Account"
			hint={
				<>
					<State ok={ok}>{state}</State>
					{hint}
					{props.problem && <span className="error">{props.problem}</span>}
				</>
			}
		>
			{props.children}
		</Row>
	);
}

/** A value the person pastes into the app's settings in Figma. */
function CopyField(props: { label: string; value: string }) {
	const [copied, setCopied] = useState(false);
	const copy = async () => {
		await navigator.clipboard.writeText(props.value);
		setCopied(true);
	};
	return (
		<label className="small">
			{props.label}
			<span className="row">
				<input readOnly value={props.value} />
				<button
					type="button"
					className="btn btn-outline"
					aria-label={`Copy the ${props.label}`}
					onClick={() => void copy().catch(() => {})}
				>
					{copied ? "Copied" : "Copy"}
				</button>
			</span>
		</label>
	);
}

function AppForm(props: {
	status: FigmaStatus;
	busy: boolean;
	problem?: string;
	run: Run;
	onCancel?: () => void;
}) {
	const [clientId, setClientId] = useState("");
	const [clientSecret, setClientSecret] = useState("");
	return (
		<Row
			label="Your team's Figma app"
			stacked
			hint="One person creates a private app in Figma, once. Everyone on the team enters its client ID and secret here."
		>
			<a
				className="small"
				href="https://www.figma.com/developers/apps"
				target="_blank"
				rel="noreferrer"
			>
				Create the app in Figma <Icon name="external" size={12} />
			</a>
			<CopyField label="Redirect URL for the app in Figma" value={props.status.redirectUrl} />
			<CopyField label="Scope for the app in Figma" value={props.status.scope} />
			<label className="small">
				Client ID
				<span className="row">
					<input
						autoComplete="off"
						spellCheck={false}
						value={clientId}
						onChange={(e) => setClientId(e.target.value)}
					/>
				</span>
			</label>
			<label className="small">
				Client secret
				<span className="row">
					<input
						type="password"
						autoComplete="off"
						value={clientSecret}
						onChange={(e) => setClientSecret(e.target.value)}
					/>
					<button
						type="button"
						className="btn btn-accent"
						disabled={!clientId.trim() || !clientSecret.trim() || props.busy}
						onClick={() => void props.run(() => api.saveFigmaApp({ clientId, clientSecret }))}
					>
						Save
					</button>
					{props.onCancel && (
						<button type="button" className="btn btn-ghost" onClick={props.onCancel}>
							Cancel
						</button>
					)}
				</span>
			</label>
			{props.problem && <p className="error">{props.problem}</p>}
		</Row>
	);
}

function TokenForm(props: { busy: boolean; problem?: string; run: Run; onCancel: () => void }) {
	const [token, setToken] = useState("");
	return (
		<Row
			label="Figma token"
			stacked
			hint="A personal access token with the file_content:read scope."
		>
			<div className="row">
				<input
					type="password"
					autoComplete="off"
					placeholder="figd_…"
					aria-label="Figma token"
					value={token}
					onChange={(e) => setToken(e.target.value)}
				/>
				<button
					type="button"
					className="btn btn-outline"
					disabled={!token.trim() || props.busy}
					onClick={() => void props.run(() => api.saveFigmaToken(token))}
				>
					Save
				</button>
				<button type="button" className="btn btn-ghost" onClick={props.onCancel}>
					Cancel
				</button>
			</div>
			<a
				className="small"
				href="https://help.figma.com/hc/en-us/articles/8085703771159"
				target="_blank"
				rel="noreferrer"
			>
				How to create a Figma token <Icon name="external" size={12} />
			</a>
			{props.problem && <p className="error">{props.problem}</p>}
		</Row>
	);
}
