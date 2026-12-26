/**
 * A queue for changes to one file: each reads what the one before it wrote, so
 * none is lost. A failed change doesn't hold the next one.
 */
export function oneAtATime() {
	let last: Promise<unknown> = Promise.resolve();
	return <T>(change: () => Promise<T>): Promise<T> => {
		const next = last.then(change);
		last = next.catch(() => {});
		return next;
	};
}
