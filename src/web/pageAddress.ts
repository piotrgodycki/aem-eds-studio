/** A name for an address from a title: "Product detail" is product-detail. */
export const slug = (text: string) =>
	text
		.normalize("NFD")
		// The accents NFD split off, and the Polish letter it leaves whole.
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/ł/gi, "l")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");

/** A new page's address: its folder as typed, each part made plain, then its title. */
export function pageAddress(folder: string, title: string): string {
	const parts = [...folder.split("/"), title].map(slug).filter(Boolean);
	return `/${parts.join("/")}`;
}
