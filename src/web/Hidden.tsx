import { useState } from "react";
import { Icon } from "./Icon.js";

/** A field shown as dots, with a closed eye that shows what was typed. A saved key never comes back to the page. */
export function Hidden(props: {
	label: string;
	placeholder: string;
	value: string;
	onChange: (v: string) => void;
}) {
	const [shown, setShown] = useState(false);
	return (
		<span className="hidden-field">
			<input
				type={shown ? "text" : "password"}
				className="mono"
				aria-label={props.label}
				placeholder={props.placeholder}
				value={props.value}
				onChange={(e) => props.onChange(e.target.value.trim())}
				autoComplete="off"
			/>
			<button
				type="button"
				className="icon-btn"
				aria-pressed={shown}
				title={shown ? "Hide" : "Show"}
				onClick={() => setShown(!shown)}
			>
				<Icon name={shown ? "eye" : "eyeOff"} size={15} label={shown ? "Hide" : "Show"} />
			</button>
		</span>
	);
}
