import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * The key to the studio's API on this computer. Any program here can reach
 * 127.0.0.1, so the API answers only the page that has the key: the desktop app
 * puts it in its own window, a browser trades a one-time link for it. It is kept
 * in memory only, so each start makes a new one.
 */
export interface LocalKey {
	/** What the page's cookie has to say. */
	value: string;
	matches: (given: string | undefined) => boolean;
	/** A path that opens the studio in a browser, once. */
	openLink: () => string;
	/** Uses a link's code; false when it is wrong or was used. */
	redeem: (code: string) => boolean;
}

export const KEY_COOKIE = "studio_key";

const random = () => randomBytes(32).toString("base64url");
const hash = (s: string) => createHash("sha256").update(s).digest();

/** `value` is fixed only in development, where the server restarts on every edit. */
export function createLocalKey(value: string = random()): LocalKey {
	const codes = new Set<string>();
	return {
		value,
		matches: (given) => given !== undefined && timingSafeEqual(hash(given), hash(value)),
		openLink: () => {
			const code = random();
			codes.add(code);
			return `/open/${code}`;
		},
		redeem: (code) => codes.delete(code),
	};
}
