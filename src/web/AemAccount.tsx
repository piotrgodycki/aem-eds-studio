import { useCallback, useEffect, useState } from "react";
import { type AemConnection, api } from "./api.js";
import { Row, State } from "./SettingsShell.js";

const STATE = {
	"signed-out": "Not signed in",
	waiting: "Waiting for the sign-in",
	"signed-in": "Signed in with Adobe",
};

/**
 * The person's own Adobe sign-in, on Adobe's page in the browser. Each agent
 * keeps its own, so the agents are named only when there are two to tell apart.
 */
export function AemAccounts() {
	const [accounts, setAccounts] = useState<AemConnection[] | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const run = useCallback(async (action: () => Promise<AemConnection[]>) => {
		setBusy(true);
		setError("");
		try {
			setAccounts(await action());
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	}, []);
	useEffect(() => void run(api.aemConnections), [run]);
	const waiting = accounts?.some((a) => a.status === "waiting");
	useEffect(() => {
		if (!waiting) return;
		const t = setInterval(() => api.aemConnections().then(setAccounts, () => {}), 1500);
		return () => clearInterval(t);
	}, [waiting]);

	if (!accounts) return <Row label="Account" hint={error || "Checking…"} />;
	if (accounts.length === 0)
		return (
			<Row
				label="Account"
				hint={
					<>
						<State ok={false}>Not available with your agent</State>
						Adobe accepts Claude Code and Codex, on macOS for now. With another agent, change the
						page in the Universal Editor.
					</>
				}
			/>
		);
	return (
		<>
			{accounts.map((a) => (
				<Account
					key={a.agent}
					account={a}
					label={accounts.length > 1 ? a.name : "Account"}
					busy={busy}
					error={error}
					run={run}
				/>
			))}
		</>
	);
}

function Account(props: {
	account: AemConnection;
	label: string;
	busy: boolean;
	error: string;
	run: (action: () => Promise<AemConnection[]>) => Promise<void>;
}) {
	const { account, busy, run } = props;
	const waiting = account.status === "waiting";
	const problem = props.error || account.error;
	return (
		<Row
			label={props.label}
			hint={
				<>
					<State ok={account.status === "signed-in"}>{STATE[account.status]}</State>
					{waiting ? (
						<>
							Finish on Adobe's page in your browser.{" "}
							{account.url && (
								<a href={account.url} target="_blank" rel="noreferrer">
									Open it again
								</a>
							)}
						</>
					) : (
						"Your own Adobe ID. AEM decides which pages you can change. Your agent keeps the sign-in on this computer."
					)}
					{problem && <span className="error">{problem}</span>}
				</>
			}
		>
			{account.status === "signed-out" ? (
				<button
					type="button"
					className="btn btn-accent btn-sm"
					disabled={busy}
					onClick={() => void run(() => api.connectAem(account.agent))}
				>
					{busy ? "Opening…" : "Sign in with Adobe"}
				</button>
			) : (
				<button
					type="button"
					className="btn btn-outline btn-sm"
					disabled={busy}
					onClick={() => void run(() => api.disconnectAem(account.agent))}
				>
					{waiting ? "Cancel" : "Sign out"}
				</button>
			)}
		</Row>
	);
}
