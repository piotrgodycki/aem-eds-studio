// The studio's site: the typed headline, the five steps, the screens in the app window, the roles, the
// download links and the latest version's number.
(() => {
	const REPO = "piotrgodycki/aem-eds-studio";

	// ── The headline ──
	// Typed out letter by letter, with a longer stop at the end of a line. The
	// whole text stays in the heading for screen readers and search engines.
	const headline = document.querySelector("[data-typed]");
	if (headline && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
		const lines = headline.innerHTML.split("<br>");
		const text = lines.join("\n");
		const typed = document.createElement("span");
		const caret = document.createElement("span");
		const untyped = document.createElement("span");
		caret.className = "caret";
		untyped.className = "untyped";
		headline.setAttribute("aria-label", lines.join(" "));
		headline.style.whiteSpace = "pre-line";
		headline.replaceChildren(typed, caret, untyped);
		const type = (count) => {
			typed.textContent = text.slice(0, count);
			untyped.textContent = text.slice(count);
			if (count === text.length) return;
			setTimeout(type, text[count] === "\n" ? 450 : 45, count + 1);
		};
		type(0);
	}

	// ── The five steps ──
	// The line runs through the steps once, when they come into view. The
	// styles do the drawing: this only marks the list as waiting, then lets go.
	const steps = document.querySelector(".steps");
	if (steps && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
		steps.classList.add("is-waiting");
		const inView = new IntersectionObserver(
			([entry]) => {
				if (!entry.isIntersecting) return;
				steps.classList.remove("is-waiting");
				inView.disconnect();
			},
			{ threshold: 0.4 },
		);
		inView.observe(steps);
	}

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
