import { useCallback, useEffect, useState } from "react";
import { type AemConnection, api } from "./api.js";
import { Row, State } from "./SettingsShell.js";

const STATE = {
	unavailable: "Not available",
	"signed-out": "Not signed in",
	waiting: "Waiting for the sign-in",
	"signed-in": "Signed in with Adobe",
};

/** The person's own Adobe sign-in, on Adobe's page in the browser. */
export function AemAccount() {
	const [aem, setAem] = useState<AemConnection | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const run = useCallback(async (action: () => Promise<AemConnection>) => {
		setBusy(true);
		setError("");
		try {
			setAem(await action());
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	}, []);
	useEffect(() => void run(api.aemConnection), [run]);
	const waiting = aem?.status === "waiting";
	useEffect(() => {
		if (!waiting) return;
		const t = setInterval(() => api.aemConnection().then(setAem, () => {}), 1500);
		return () => clearInterval(t);
	}, [waiting]);

	if (!aem) return <Row label="Account" hint={error || "Checking…"} />;
	const problem = error || aem.error;
	return (
		<Row
			label="Account"
			hint={
				<>
					<State ok={aem.status === "signed-in"}>{STATE[aem.status]}</State>
					{aem.reason ??
						(waiting ? (
							<>
								Finish on Adobe's page in your browser.{" "}
								{aem.url && (
									<a href={aem.url} target="_blank" rel="noreferrer">
										Open it again
									</a>
								)}
							</>
						) : (
							"Your own Adobe ID. AEM decides which pages you can change. Claude Code keeps the sign-in on this computer."
						))}
					{problem && <span className="error">{problem}</span>}
				</>
			}
		>
			{aem.status === "signed-out" && (
				<button
					type="button"
					className="btn btn-accent btn-sm"
					disabled={busy}
					onClick={() => void run(api.connectAem)}
				>
					{busy ? "Opening…" : "Sign in with Adobe"}
				</button>
			)}
			{(waiting || aem.status === "signed-in") && (
				<button
					type="button"
					className="btn btn-outline btn-sm"
					disabled={busy}
					onClick={() => void run(api.disconnectAem)}
				>
					{waiting ? "Cancel" : "Sign out"}
				</button>
			)}
		</Row>
	);
}
