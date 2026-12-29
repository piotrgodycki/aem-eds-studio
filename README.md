<p align="center">
  <img src="docs/assets/icon.png" width="96" height="96" alt="AEM EDS Studio">
</p>

<h1 align="center">AEM EDS Studio</h1>

<p align="center">
  Turn designs and plain words into AEM Edge Delivery blocks with your AI agent.<br>
  Anyone on the team takes a feature from idea to pull request. Developers review and merge. For macOS.
</p>

<p align="center">
  <a href="https://piotrgodycki.github.io/aem-eds-studio/"><img alt="Download for macOS (Apple Silicon)" src="https://img.shields.io/badge/macOS-Apple%20Silicon-ff5a36?style=for-the-badge&logo=apple&logoColor=white"></a>
  <a href="https://piotrgodycki.github.io/aem-eds-studio/"><img alt="Download for macOS (Intel)" src="https://img.shields.io/badge/macOS-Intel-1d1d1a?style=for-the-badge&logo=apple&logoColor=white"></a>
</p>

<p align="center">
  <a href="https://github.com/piotrgodycki/aem-eds-studio/releases"><img alt="Release" src="https://img.shields.io/github/v/release/piotrgodycki/aem-eds-studio?color=ff5a36"></a>
  <a href="https://github.com/piotrgodycki/aem-eds-studio/actions/workflows/desktop.yml"><img alt="Desktop build" src="https://github.com/piotrgodycki/aem-eds-studio/actions/workflows/desktop.yml/badge.svg"></a>
  <a href="https://www.npmjs.com/package/aem-eds-kit"><img alt="Engine: aem-eds-kit" src="https://img.shields.io/npm/v/aem-eds-kit?label=engine%20aem-eds-kit&color=1d1d1a"></a>
</p>

![A project: the side menu with every screen and the role, and the agent's answer about the blocks in the chat](docs/assets/chat.png)

Describe a block or paste a design link; your AI agent builds it, you review it, a developer accepts it. Engine: **[aem-eds-kit](https://github.com/piotrgodycki/aem-eds-kit)**.

## Features

- Chat with your project: ask, drop in designs, screenshots, PRs; say yes to a proposed block or change
- Blocks from Figma, a web page, a screenshot or plain words
- Review on desktop, tablet and phone (or all three), click an element to say what to change
- QA with Select: an element's size, font, colours, margin and padding as in DevTools, a screenshot with them drawn on, and Report, which opens a GitHub issue with both, or a Bug in Jira or Azure DevOps with the screenshot attached. What to test adds scenarios and edge cases to it, your own or suggested by the agent. Paste, drop or attach your own screenshots and they go with the report. In Jira the images show in the issue's description
- Linked repositories (Project settings): connect a shared block library or the service the site calls, from GitHub or a folder, and the chat's agent reads them too and says which repository needs a change. It changes only the open project
- Jira or Azure DevOps as the project's tracker (Project settings): QA reports go there, and a draft on feature/STUDIO-12 links to STUDIO-12, and so does the pull request it opens when the tracker is Jira. The token is kept in the system keychain
- Comments in a review: QA, or anyone, selects an element, says what is wrong and adds pictures. The comment stays pinned there with a number until someone resolves it or asks the agent to fix it. The ones still open go into the pull request's description
- One working copy per draft: each message in the review is a change applied at once, Undo takes it back, and nothing reaches GitHub before the pull request
- Pull requests a developer can judge on one screen: a short summary, Before / After test URLs, the results of the checks and the project's lint, the design next to the block, the agent, its model and the cost, and screenshots; reviewers and assignee
- Ticket branches (`feature/STUDIO-1`, `bug/STUDIO-2`)
- Edit content in DA or the Universal Editor from the project and the review: the link is found from the repository (DA) or pasted (UE), and checked
- Environments, for a site with a separate AEM author for stage and for production: add them in Project settings under Content, each with its Universal Editor link and its Edge Delivery site. A switch beside the project's name picks the one you edit, and the studio starts on the one visitors don't see. A text change from the chat names its environment and stays with it, and publishing on the live one asks once more. Releases and Performance are always about the live site
- Change a page's text by asking in the chat, for a site in DA or AEM: see it before and after, accept it, and the studio saves it and previews the page. In AEM it is saved with your own Adobe ID, signed in from the studio with no terminal, and the card opens the page in the Universal Editor
- Copy a block as a table for Document Authoring (da.live), with texts the agent writes when the block has none and a line where each image goes
- Blocks: click one to see it in every variant, or one picked from a dropdown, on desktop, tablet and mobile, with sample text, and Select an element to read its values as in DevTools, save its picture or report it. The ones that need a look come first, with what to do (unused ones that can go, ones on many pages to test widely, ones seen but rarely clicked, ones that send no events) and each block's pages, views, click rate and last change, for estimating QA and development work. When neither the pages nor RUM can be read, it says the blocks are not checked yet and links to Performance. Also third parties, data layer, page metadata, events, GTM (its container ID from the sheet in the content tree, with Edit in DA)
- Docs of each block, next to its preview: what it is for, the fields an author fills in with their help, its styles, files, events and last changes, read from its code with no agent. Edit what it is for, and it is saved in the block's README, by pull request when the project is on GitHub
- Performance: a verdict for the site from its RUM data, with LCP, INP and CLS each on a scale against Google's thresholds, then what to fix, the biggest win first, each with a button to the page or to the function in Code. Below are what runs in each loading phase with third parties flagged (pick a function to open it in Code at its line), the pages to look at and a go-live check of the CDN against Adobe's guides. The RUM data is connected in Project settings, under Performance: pick the site from the domains the project is known by (its production domain, the repository on aem.live and aem.page, or another one to type) and paste its RUM domain key, which stays in the keychain. RUM Explorer opens Adobe's own dashboard for the domain
- Analytics per block: events, names, data layers
- The page event is yours: its name and every field (start from the default, GA4 or the Adobe Client Data Layer, a dot nests a field), each from metadata, the URL, a query parameter, a built-in, a fixed value or a function the agent writes, saved as a pull request and checked on the published pages
- Your own events for blocks, with their fields (an attribute, an element's text, the block's position, the link, a page event field): defined once in Analytics, picked in a block's Analytics, also for clicks on one element
- Agents: every run numbered (AG-142), grouped, filtered, kept across restarts
- New issue on the Manager's Home: an Epic, Feature, Bug or Task, each with its own icon and template. The description starts with the template's headings, you write what you know, and Improve writing has the agent rewrite it to the template and complete it from the project, screenshots, files and the block it is about. What the agent changed is marked, with Undo. Ask for more changes (all of it, or a sentence you select). Templates changes each type's sections and the agent's rules for the project, so every issue reads the same. Send to picks where Create opens it: GitHub, Jira or Azure DevOps, and Slack (a webhook in Project settings), one or several at once
- Code: the project's own files in VS Code's editor, with an icon for each file type, completions from the project's modules and custom properties, F12 to a definition. Files and folders are made, renamed and moved in the tree, by dragging or from their menu. Also Changes, where files are staged and unstaged as in VS Code, each with its diff, and committed on a branch or sent out as a pull request. The branch's name opens a list to switch to another branch or start a new one, and uncommitted files come along. Select code to ask the chat about it: a message box opens under the editor with the lines attached, and the answer comes there. Close turns it off, Ask the chat turns it on. The studio's own working files in `tmp/eds-cli` stay out of it
- One side menu for a project, the same for everyone: Chat, Home, then Work (Drafts in review, Work board, Releases), Site (Code, Blocks, Templates, Performance, Analytics, Migration, Setup) and Studio (Agents, Usage), each group folding away. The last chats and the pull requests are below them. Only the open project is in the menu, on top, and leads to All projects. The menu's foot is one line: the role, Settings and Help. Every screen says under its title what it is for
- Roles: Manager, DEV, QA, DevOps or Author, always in that order, picked once and changed in the side menu. The role shapes two things, nothing is locked. A project opens on its chat. Home is the role's own screen: a developer's drafts to review and agents at work, the 30-day report, the drafts to check with the pages that have problems, what is ready to release, or the blocks to use. And the chat: its suggestions, and an agent that answers a Manager about progress and size, QA about what to test and where, DevOps about what a release changes and which pages it reaches, and an Author about blocks and their tables
- A tour for each role: once the role is picked, four short notes point at the real parts of Home and the side menu. The tour shows once and is not offered again after a restart or an update. Help opens any role's tour again, the setup guide, and your role's first steps, ticked as you do them
- Any project file from the chat: ask for a new block from a description or a script, for styles or for Universal Editor models. The agent works on a copy, a card shows the changed files with their diff, and Accept opens a pull request. Your own files are never touched
- Page changes from the chat (DA projects): an Author asks for a change in words, the agent proposes it, and a card shows each changed section before and after. Accept writes the page to DA and previews it, Publish puts it live. The DA token goes in Project settings, kept in the keychain
- Only developers approve: everyone can open a pull request or change a page, and the site's own rules decide who approves. Project settings' Who can merge checks the default branch on GitHub (a pull request, approvals, code owners, required checks). Publish uses your own AEM token (Project settings, kept in the keychain), so your role on the site decides. Without the publish role, Ask a developer to publish opens a `publish-request` issue, and a developer publishes it from Releases
- Migration: the AEM 6.5 or AEM as a Cloud Service project the site moves from, read from a linked repository with no agent. Every component is in one of four groups: the agent ports it, a standard block, nothing to build, needs a decision, with how often the content uses it and what it becomes. Hours for one component of the two groups that take work are the team's own and kept on the project, and Copy as an estimate gives the list as text. A component opens the chat with the request started. Below are the templates, styles, header and footer, redirects and backend code. Needs aem-eds-kit 0.4.166
- Analytics: the tags on the site, what every page sends and the events blocks push, each group with a line on what it is. Setup: how the site is built (content, blocks, Universal Editor, design tokens, fonts), each fact with a link to where it lives, and the icons in `icons/` shown with their names
- What the studio saved: blocks accepted, first tries, versions each, time to accept, agent minutes and cost, on the Manager's Home and in the agents palette
- Agents palette in the screen's corner while the studio is in the background. While a project is open, it calls work elsewhere "Another project", so another client's name stays off a shared screen
- Templates: a list with a picture of the page each one makes, taken again when the template or its blocks change. Each row's menu renames, duplicates or deletes the template. New template asks for a name, then you build the page in three columns: the project's blocks with a search, the template's sections and blocks in order (drag and drop, a style per section), and the whole page live with the project's own blocks and the site's header and footer, on desktop, tablet or phone. A block opens to its starting content from its Universal Editor fields and its variant, picked from the block's own variants. Every change saves by itself, and Undo and Redo (Ctrl+Z) take it back
- New page, on a template and on the Author's Home: give a title, a folder and a description, and the page is saved in Document Authoring with the template's blocks and starting content, and previewed. It never replaces a page that exists and isn't published. From there, fill it in with the agent in the chat, or open it in DA. Sites with their pages in AEM (the Universal Editor) aren't supported yet
- Templates for the whole team: Share with the team opens a pull request that adds the template to the repository (`.studio/templates/`). Once it is merged, everyone who opens the project in the studio has it. Each template says whether it is the team's, changed here, in review or only on this computer. Changes and removals go by pull request too, and Back to the team's version drops yours
- Every pull request the studio opens ends with What to test: the blocks it changes with the pages they are on (linked on the branch's preview), shared code that reaches every page, and authoring changes, so QA knows where to look
- Work board: GitHub pull requests and issues with the studio's own work, from To do to Done. Each column says what it holds, and each card who it waits for: the reviewer, the assignee, or Unassigned. A click on a card opens it on the whole screen, at its own address: the description, and beside it the status, the checks, QA's screenshot, Open on GitHub and Preview. Ask in chat opens a new chat with the card attached, Copy link copies its GitHub address and Copy as text the whole card. Work board leads back. On the card you set its status by hand (kept as a `status: …` label, Back to automatic removes it), an estimate (typed, or Suggest asks the agent for a range and why) and the time spent with Log time. Dragging a card to another column does the same as its Status, and an issue dropped on Done is closed. While an agent works on a card (its issue or pull request is attached in the chat), the card says so, with Pause and Stop, and an issue in To do shows in In progress. Stop ends the run and the issue goes back to To do. Pause ends it too and puts a `paused` label on GitHub: no chat with that card attached starts an agent until Resume, which asks the agent the same again from the start. The estimate and the entries live in one comment the studio keeps on the issue or pull request, so the team reads them on GitHub too. Finished cards with their estimate and real time go to the agent's next suggestion, and tiles and rows show the time against the estimate. Board and List switch between tiles in columns and one row per card, and the choice is kept on the device. To release holds the pull requests that passed QA with nothing holding them back and the requests to publish a page, which are released from Releases. A filter shows only the columns of one role: DEV, QA, DevOps or Manager. With Jira as the project's tracker its issues are on the board too, in the column of their Jira status, with Open in Jira. They are only read: the status is changed in Jira. An issue with an open pull request shows as that pull request, with a link to its key
- Releases: the pull requests and pages that are ready to go live, and what holds the rest back (a failed check, a missing approval, QA, a conflict). Pick what goes out and the studio merges the code, waits for it on the live site, publishes the pages and checks the live site: pages that don't open, blocks and scripts that fail, and a slower page than before. It stops at the first step that fails, and the notes of each release can be copied. GitHub's rules and your own AEM token still decide who may merge and publish. A release starts only on the computer, a paired phone can follow it. Quitting the app while one runs asks first
- From your phone: pair with a QR code (Wi-Fi or Tailscale), and the project is its chat, see [docs/remote.md](docs/remote.md)
- Logs in Settings → Logs
- A new version of the studio is announced by a note at the bottom of the side menu. Restart now updates the app and asks first when an agent is working. Closing the note leaves a small button for later
- Settings and Project settings each open with a menu on the left and one pane at a time. Settings: General (You work as, the preview port, the agents palette, updates), Connections (GitHub, the Adobe sign-in for AEM, Figma), Network access, Setup, Logs and About. Project settings: General (the project's name in the studio, the default agent, the ticket key and tracker), Content (where pages are edited, the DA and AEM tokens), Repository (Who can merge), Linked repositories, Share and Remove. Project settings keeps your edits until Save changes, which says how many wait
- One setup for the whole team (Project settings, Share): the default agent, ticket key, tracker, issue templates, content link or environments, RUM domain, linked repositories and migration hours are kept in `.studio.json` in the project's repository. The studio reads it from the main branch, and changing one of them opens a pull request. The same settings can be exported and imported as a file, and an import shows what changes first. Tokens, keys and your Jira email are never in either. Keep `.*` in the repository's `.hlxignore`, as Adobe's boilerplate has it, so the site doesn't publish the file
- Connect Figma signs you in on Figma's own page, and access renews by itself. Your team needs one private app in Figma: one person creates it with the redirect URL and scope from Settings → Connections, and everyone enters its client ID and secret there. Share the secret through a password manager. A personal access token works too
- Safe by default: agents stay in the project, tokens in the system keychain

<p>
  <img src="docs/assets/review.png" width="64%" alt="A draft under review next to the side menu: the device switch, Select, Comments, Undo, Accept, and the box for changes under the preview">
  <img src="docs/assets/phone.png" width="31%" alt="A project on a phone: one slim bar over its chat">
</p>

## Install

Download from the [site](https://piotrgodycki.github.io/aem-eds-studio/) or [Releases](https://github.com/piotrgodycki/aem-eds-studio/releases). The app is for macOS, signed and notarised. You need an agent signed in with your account and `git`; no Node. The site's [guide for teams](https://piotrgodycki.github.io/aem-eds-studio/guide.html) walks through the setup. [How to use the studio](https://piotrgodycki.github.io/aem-eds-studio/how-to.html) goes task by task, with where to click.

## Development

Electron, React 19 and Hono in TypeScript; tests with Vitest, lint with Biome.

```bash
pnpm install
pnpm run desktop                                  # build and open the app
STUDIO_KEY=dev pnpm run dev:server                # API on :4600; the fixed key outlives its restarts
pnpm run dev:web                                  # UI with hot reload; open the link dev:server prints, on this port
pnpm run lint && pnpm run typecheck && pnpm test  # tests use a fake eds
```

`pnpm install` turns on the git hooks in `.githooks`. Before every push, `pre-push` runs lint, typecheck and the tests, the same checks CI runs on a pull request (`git push --no-verify` skips it). CI also runs the test review gate: a pull request that changes `tests/` names who wrote the tests, who reviewed them (a different model or a person) and where the code was broken to see a test fail. The desktop build on macOS and Windows runs on a pull request only when packaging can change, and on every release.

Docs: [architecture](docs/architecture.md), [releases](docs/releases.md), [the site](docs/site.md), [changelog](CHANGELOG.md).

## License

MIT © Piotr Godycki
