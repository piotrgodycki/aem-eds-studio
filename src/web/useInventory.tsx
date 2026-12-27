import { useCallback, useEffect, useState } from "react";
import { api, type Inventory } from "./api.js";
import { Icon } from "./Icon.js";

/** What the project already has (`eds inspect`), read once per screen, with Refresh. */
export function useInventory(projectId: string) {
	const [inv, setInv] = useState<Inventory | null>(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const read = useCallback(async () => {
		setBusy(true);
		setError("");
		try {
			setInv(await api.inventory(projectId));
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	}, [projectId]);
	useEffect(() => {
		void read();
	}, [read]);
	return { inv, error, busy, read };
}

export function Refresh(props: { busy: boolean; onClick: () => void }) {
	return (
		<button
			type="button"
			className="btn btn-ghost btn-sm"
			disabled={props.busy}
			onClick={props.onClick}
		>
			<Icon name="history" size={14} /> {props.busy ? "Reading…" : "Refresh"}
		</button>
	);
}
