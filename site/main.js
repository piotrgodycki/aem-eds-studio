// The studio's site: the screens in the app window, the roles, the download links and
// the latest version's number.
(() => {
	const REPO = "piotrgodycki/aem-eds-studio";

	// ── The app window ──
	// Only the first screenshot is in the markup's `src`. The others load when
	// their tab is first picked, so the page opens with one picture.
	const tabs = document.querySelectorAll(".screen-tabs button");
	const screens = document.querySelectorAll(".window-screens img");
	const caption = document.querySelector(".screen-caption");
	for (const tab of tabs) {
		tab.addEventListener("click", () => {
			for (const other of tabs) other.setAttribute("aria-pressed", String(other === tab));
			for (const screen of screens) {
				const shown = screen.dataset.screen === tab.dataset.screen;
				if (shown && !screen.src) screen.src = screen.dataset.src;
				screen.classList.toggle("is-shown", shown);
			}
			caption.textContent = tab.dataset.caption;
		});
	}

	// ── Roles ──
	// A tab shows its role's Home. The arrow keys move between the tabs.
	const roleTabs = [...document.querySelectorAll(".role-tabs [role=tab]")];
	const showRole = (tab) => {
		for (const other of roleTabs) {
			const selected = other === tab;
			other.setAttribute("aria-selected", String(selected));
			other.tabIndex = selected ? 0 : -1;
			document.getElementById(other.getAttribute("aria-controls")).hidden = !selected;
		}
	};
	for (const [index, tab] of roleTabs.entries()) {
		tab.addEventListener("click", () => showRole(tab));
		tab.addEventListener("keydown", (event) => {
			const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
			if (!step) return;
			event.preventDefault();
			const next = roleTabs[(index + step + roleTabs.length) % roleTabs.length];
			showRole(next);
			next.focus();
		});
	}

	// ── Download ──
	// The markup links to the release page, so crawlers never fetch an
	// installer. A real click (isTrusted, which scripts can't fake) on a Mac
	// goes straight to the installer named by data-dl.
	const platform = navigator.userAgentData?.platform || navigator.platform || "";
	const onMac = /mac/i.test(platform) || /Macintosh/.test(navigator.userAgent);
	document.addEventListener("click", (event) => {
		const link = event.target.closest("a[data-dl]");
		if (!link || !event.isTrusted || !onMac) return;
		event.preventDefault();
		window.location.href = `https://github.com/${REPO}/releases/latest/download/AEM-EDS-Studio-${link.dataset.dl}.dmg`;
	});

	// ── Latest version ──
	// Asked from GitHub, so a release needs no change here. Without an answer
	// the page keeps the words it came with.
	const versionLabels = document.querySelectorAll("[data-version]");
	if (versionLabels.length) {
		fetch(`https://api.github.com/repos/${REPO}/releases/latest`)
			.then((response) => (response.ok ? response.json() : null))
			.then((release) => {
				const version = release?.tag_name?.replace(/^v/, "");
				if (!version) return;
				for (const label of versionLabels) label.textContent = version;
			})
			.catch(() => {});
	}
})();
