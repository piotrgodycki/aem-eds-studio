# The site

The studio's site is at <https://piotrgodycki.github.io/aem-eds-studio/>. It is for the whole team, not only developers: what the studio is, the path from an idea to the live site, the roles, the main screens, setup and questions. The command line has its own site, [aem-eds-kit](https://piotrgodycki.github.io/aem-eds-kit/).

## Files

Everything is in `site/`, plain HTML, CSS and JavaScript with no build step.

| File | What it is |
| --- | --- |
| `index.html` | The landing page |
| `guide.html` | The guide for teams: setup for someone who has never opened a terminal, and the GitHub rules that keep approval with developers |
| `how-to.html` | How to use the studio: a table of what you can do, where to open it and who usually does it, then short steps for each task. Connecting Figma is here: the token, its scope and Figma's limits. It describes released features only |
| `styles.css` | The styles of every page. The colours and fonts are the app's own, from `src/web/styles.css` |
| `main.js` | The typed headline, the five steps, the tabs of the app window, the roles, the download links and the latest version's number |
| `img/` | Screenshots as WebP. The ones in the feature cards are pieces of a screen, cut so the interface shows at its real size |
| `og-image.png` | The picture a shared link shows, 1200 by 630 |

## Preview

```bash
python3 -m http.server 4173 --directory site
```

Open <http://localhost:4173> and check a change at 1280 and 390 pixels wide.

## Publishing

`.github/workflows/pages.yml` publishes `site/` to GitHub Pages on every merge to `main` that changes it. It can also be run by hand from the Actions tab.

One-time setup: Settings, Pages, Source = GitHub Actions.

## Releases

A release needs no change to the site. The download buttons link to the latest release, and `main.js` asks GitHub for its version number.

## Roles

The window in the roles section is drawn in HTML, not a screenshot. Each role shows its own kind of work with sample data of `acme-site`: numbers and site health for Manager, a diff for DEV, three screens for QA, the steps of a release for DevOps and a block's table for Author. The list headings follow each role's Home in `src/web/Homes.tsx`. When a Home changes, change the markup in `index.html` to match.

## Screenshots

The screenshots show the sample project `acme-site`. When a screen changes, replace its picture in `site/img/` with one of the same size, taken at 1280 by 800 on a HiDPI screen.
