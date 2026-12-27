/** Fallback faces are the same font again, so they don't get a chip of their own. */
export function fontNames(fonts: string[]): { shown: string[]; fallbacks: number } {
	const real = fonts.filter((f) => !/-fallback$/i.test(f));
	const seen = new Map<string, string>();
	for (const f of real) {
		const key = f.toLowerCase().replace(/[\s-]+/g, " ");
		if (!seen.has(key))
			seen.set(
				key,
				key.replace(/\b[a-z]/g, (c) => c.toUpperCase()),
			);
	}
	return { shown: [...seen.values()], fallbacks: fonts.length - real.length };
}
