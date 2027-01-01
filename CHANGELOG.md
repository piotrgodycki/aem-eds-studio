# Changelog

All notable changes to aem-eds-studio. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- The site says the idea behind the studio: everyone is full stack. One person takes a change from the first words to a pull request, even without knowing how to code, and a developer approves it (STUDIO-610)
- **Clear the cache** on the CDN screen, for a published change that doesn't show yet. Paste the links from the browser, one a line, up to 20 at a time. A published page in Sites has a *Clear cache* button too (STUDIO-608)
  - Hard works on every site through Edge Delivery. The card then says whether the site's domain serves the new version
  - Soft and Whole site work on Adobe's CDN of AEM as a Cloud Service, with its purge key from Cloud Manager. The key is in Project settings, under Performance, and is kept in the keychain
  - The live site asks first, and Whole site asks for its domain to be typed

### Changed
- Migration, before an AEM project is linked: the screen says what it gives and links the project right there, from GitHub or a folder, then reads it. A linked repository that is not an AEM project is named with the reason (STUDIO-614)
- The app comes with EDSX Kit 0.5.10, which clears the cache (STUDIO-608)
- Fewer descriptions. The line under a screen's title is gone, and so are the notes beside headings that repeated them, in Settings too. Warnings and hints that say something new stay (STUDIO-612)
- Shorter cards on the Work board. A title takes up to three lines, without the ticket key it starts with. Under it is only the person the card waits for, or a pull request's author, and the time. The whole title, the author and the date are in the card's details, in List and in the card's tooltip. The lines under the columns' names are now tooltips too (STUDIO-615)
- A card dropped on another column of the Work board leaves no column outlined (STUDIO-615)

### Fixed
- A draft's preview on a tablet or a phone shows the whole width of the block. The device's frame cut 12 px off its right side, so a panel with equal margins seemed to touch the edge (STUDIO-620)

## [0.4.17] - 2026-12-31

### Added
- **Redirects, Meta and Sitemap**, three screens for QA filled by one crawl of the site. It runs only when someone starts it, and only reads (STUDIO-603)
  - Redirects: addresses that answer 301, 302, 404 or 500, with the pages that link to them. Report a failure as an issue, ask the agent to fix a link, or copy a row for the redirects sheet. Paste the addresses of the site before this one to see which lead nowhere
  - Meta: each page's title, description, share image, canonical link and noindex, and what is wrong with them
  - Sitemap: what is in it by mistake and what is missing. A pull request writes its settings, and after the merge *Apply to the site* makes the new one
  - Both tables have a search and a CSV

### Changed
- The app comes with EDSX Kit 0.5.6, which crawls the site and writes the settings of the sitemap (STUDIO-603)

### Fixed
- The Blocks screen shows the header and the footer, with the content of the site's `/nav` and `/footer` pages, where it said they can't be shown alone. It needs EDSX Kit 0.5.6 (STUDIO-604)
- The site's download buttons give the installer its new name, `EDSX-Studio-mac-arm64.dmg`. They still fetched the copy under the old one (STUDIO-601)

## [0.4.16] - 2026-12-30

### Changed
- The studio is now EDSX Studio: Adobe doesn't allow its marks, or a short form of them, in the name of someone else's product. The app updates as usual and keeps your projects, settings and sign-ins. The command line it runs on is EDSX Kit (STUDIO-590)
- The repository is now `piotrgodycki/edsx-studio` and the site <https://piotrgodycki.github.io/edsx-studio/>. The app looks for updates there. Versions installed before keep updating, because GitHub sends the old address to the new one (STUDIO-592)
- The app comes with EDSX Kit 0.5.0, now from the npm package `edsx-kit`. When it finds no `eds` it can use, Setup shows how to install the new package (STUDIO-594)
- The GitHub App you connect with is now called EDSX Studio, and *Choose repositories on GitHub* opens its new page. You stay signed in (STUDIO-596)
- A release builds only the macOS app. The Windows one was built and tested each time but never released. Pull requests that can change packaging still build it (STUDIO-586)
- A shorter README: 13 sentences on what the studio does in place of the long Features list. The details are in `docs/architecture.md` (STUDIO-587)

### Fixed
- The Figma row in Settings, Setup has a Connect Figma button, which opens Connections at Figma. The rows there have no wide gap after the mark any more (STUDIO-598)

## [0.4.15] - 2026-12-29

### Security
- Known vulnerabilities in the libraries the studio ships are patched: DOMPurify, which cleans the hints in the code editor, hono, the studio's local server, and semver, used by the updater. The editor came with its own old copy of DOMPurify, so the build now takes the patched one (STUDIO-578)
- The desktop build packages the app with tar 8, which fixes the rest of the known vulnerabilities. tar is not part of the app (STUDIO-579)
- The studio works only inside the project's folder. A project with a link that leads out of it can't be added or opened, and the message names the link. Links in `node_modules`, `.git`, `.env` files and the settings of editors and agents don't count, since the studio leaves those alone. When another link in the project opens one of those folders, its links count too. Before, chat files, templates and comments could be saved through one. Such a project can still be removed from the list (STUDIO-550)
- Ships aem-eds-kit 0.4.177, the first whose `eds` works only inside the project's folder, and needs it when you use your own `eds`. Before, `eds draft discard ../../../x` deleted a folder outside the project (STUDIO-568)
- A project's id in an address can't be a path. With one, a paired phone could read a chat file from another folder (STUDIO-550)
- A GitHub repository's name can't be a path such as `../..`, which reached folders outside the studio's own (STUDIO-550)

### Added
- What a function does, in Code: Cmd (or Ctrl) and a click on a function in a JavaScript file opens a card under its name. A browser function comes with what it gives back and a link to MDN, the project's own with its description and parameters from the comment above it. When nobody described it, the card shows how its code starts and Explain in chat. No agent is asked until then. Go to definition is on the card, a second click, or F12 as before (STUDIO-577)
- CDN, a new screen under Site: the go-live check of the site's domain, moved from Performance, and the rules of Adobe's own CDN (redirects, origins, traffic, headers), each with a link to its line. The rules can be in another repository: link it and the studio reads them there, without changing it. When there are none, Create settings writes them from Adobe's guide for the CDN you pick. Needs aem-eds-kit 0.4.186 (STUDIO-575)
- Docs, a tab next to Preview for each block: what the block is for, the fields an author fills in with their help, its styles, files, breakpoints, the events it sends and its last changes. It is read from the block's code with no agent, so it is never out of date. Edit changes what the block is for, and saving keeps all of it in the block's README, by pull request when the project is on GitHub. A block built with the agent comes with its README. Needs aem-eds-kit 0.4.181 (STUDIO-563)
- Sites, a new screen under Site: the site's pages as a tree, from AEM or Document Authoring, each published, changed since publishing or not published. Find a page by its title or address, or list only the changed or the unpublished ones. The picked page shows its preview, when it was changed and published and by whom, with Change it in the chat, Edit, Preview, Live page and Publish. Without the publish role, Publish offers to ask a developer. In AEM your agent reads the list, so it is kept and read again with Refresh. With environments, each has its own. New pages, moving and deleting are not there yet. Needs aem-eds-kit 0.4.178 (STUDIO-569)
- Environments, for a site with a separate AEM author for stage and for production on the same code. Add them in Project settings under Content: a name, the Universal Editor link, the Edge Delivery site and which one visitors see. A switch beside the project's name picks the one you edit, and the studio starts on one visitors don't see. A text change from the chat names its environment and stays with it, and publishing on the live one asks once more. A project with one author looks as before. (STUDIO-561)
- The team's settings in the repository: Project settings, Share adds `.studio.json` by pull request, and once it is merged everyone who opens the project has the same default agent, ticket key, tracker, issue templates, content link or environments, RUM domain, linked repositories and migration hours. From then on Save changes is Open pull request for these settings: the change works on your computer at once, for the team after the merge. What you changed yourself is never replaced, and Back to the team's drops it. Tokens, keys, your Jira email, linked folders and the project's name in the studio stay on your computer (STUDIO-558)
- The site has a How to page: a table of what you can do in the studio, where to open it and who usually does it, then short steps for each task. Connecting Figma is spelled out: the personal access token and its one scope, where to paste it, and what to do when Figma's read limit is reached (STUDIO-556)
- Connect Figma, in Settings under Connections: sign in on Figma's own page instead of pasting a personal token, and access renews by itself. It goes through your team's own private Figma app: one person creates it once, with the redirect URL and scope shown there, and everyone enters its client ID and secret, which stay in the system keychain. A personal token still works. Needs aem-eds-kit 0.4.167 (STUDIO-549)
- Migration, a new screen under Site: link the AEM 6.5 or AEM as a Cloud Service project's repository and the studio reads what it holds, with no agent. Every component is sorted into the agent ports it, a standard block, nothing to build or needs a decision, with how often the content uses it. The estimate counts your team's hours for one component, kept on the project, and Copy as an estimate gives it as text. Migrate in chat and Ask in chat start the request for one component. Needs aem-eds-kit 0.4.166 (STUDIO-539)
- Comments in a review: Select an element, say what is wrong, add pictures and press Comment. It stays pinned there with a number and no agent starts. The list beside the preview has Fix with the agent, for one comment or all of them, and Resolve. For QA, Enter leaves a comment. Comments still open when the pull request is opened go into its description, with their pictures (STUDIO-527)
- The studio has its own site at https://piotrgodycki.github.io/edsx-studio/, written for the whole team: what the studio is, the path from an idea to the live site, the roles, the main screens, setup and questions. The guide for teams moved there from the aem-eds-kit site. A merge to `main` that changes `site/` publishes it (STUDIO-525)
- The Work board shows the project's Jira issues next to GitHub's cards, when Jira is its tracker. An issue stands in the column its Jira status says: to do, in progress and done as Jira groups them, and within in progress by name (Code Review, In QA, Ready to release). A click opens it with its description and Open in Jira. Its status is changed in Jira. An issue with an open pull request shows as that pull request, with a link to the key. When Jira or GitHub can't be read, the other still shows, with the reason above the board (STUDIO-194)
- A pull request the studio opens links the Jira issue its branch or title names, e.g. STUDIO-12 for feature/STUDIO-12 (STUDIO-194)
- New page from a template, on the Templates screen, in the builder and on the Author's Home: a title, a folder and a description, and the page is saved in Document Authoring with the template's blocks and starting content, and previewed. It never replaces a page that exists and isn't published. Fill it in with the agent opens the chat with the request started. Not yet for sites with their pages in AEM. Needs aem-eds-kit 0.4.161 (STUDIO-212)
- Share with the team, on a template: a pull request adds it to the repository (`.studio/templates/`), and once merged everyone who opens the project has it. Each template says whether it is the team's, changed here, in review or only on this computer. Changes and removals go by pull request too, and Back to the team's version drops yours (STUDIO-212)
- Tablet in a template's preview, 768px wide (STUDIO-212)
- The pull request of an accepted draft shows on one screen whether the block is ready: the results of `eds block check` and the project's lint, a link to the design with its picture next to the block's, and the agent, its model and what the block cost. Needs aem-eds-kit 0.4.160 (STUDIO-129)
- Drag a card on the Work board to another column, the same as its Status. An issue dropped on Done is closed, a pull request gets there only by merging (STUDIO-131)
- A card shows the agent working on it, once its issue or pull request is attached in the chat, with Pause and Stop. Stop ends the run and the issue goes back to To do (STUDIO-131)
- Pause puts a `paused` label on GitHub and keeps agents off the card for the whole team. Resume asks the agent the same again from the start (STUDIO-131)
- Name in the studio, in Project settings under General: call a project Coffee Site instead of its repository or folder. The side menu, the header, the chat and the list of projects use it, and the list still says which repository it is. It stays on this computer, nothing changes on GitHub or on the site, and an empty name goes back to the repository or folder (STUDIO-510)
- What's new after an update: a note at the foot of the side menu names the version and its first new things, and See what's new opens the whole list, each change with its details. It stays until you close it or open the list, also after a restart. After several versions at once it tells all of them, and a first install shows none (STUDIO-584)

### Changed
- The Migration screen works with the aem-eds-kit the studio bundles: 0.4.167 has the `eds migrate scan` it runs, and an older CLI is refused with one message for every screen (STUDIO-543)
- Export and import carry all of the settings a team shares, not only the agent and the content link. Import is also in Project settings, Share, and shows what the file changes before anything is saved (STUDIO-558)
- Full HD (1920px) is the desktop width everywhere: previews of blocks and drafts start at it instead of 1440, a template's preview is laid out at it instead of 1280, and so is an element's picture when no width is given. The phone stays at 390px. The laptops are still in the device list, and a device you picked for drafts is kept (STUDIO-545)
- Setup's rows lost the grey line that repeated them: Content, Blocks, Design tokens, Fonts and Icons show only their name and value. Universal Editor keeps its line (STUDIO-541)
- On the site the tabs over the app window are five columns with an icon and a short line each, and the screens change by themselves until a tab is clicked. The closing call shows a block being built as three sheets, in place of the cube (STUDIO-537)
- On the site the five steps light up one after another when they come into view (STUDIO-535)
- The site's roles section is a switcher: pick a role to see its Home and a question the agent answers (STUDIO-528)
- On the site each role's window shows its own kind of work: numbers and site health for Manager, a diff for DEV, three screens for QA, the steps of a release for DevOps and a block's table for Author (STUDIO-531)
- The site says a release is done by DevOps or a developer, and the labels under the five steps stand on one line. In the site's header the GitHub link has GitHub's mark and Download has its arrow. The headline is typed out, and under it stand the agents the studio runs, with their makers' marks. The closing call has the turning cube of the aem-eds-kit site (STUDIO-531)
- The README's screenshots show the current app, with the new side menu (STUDIO-508)
- The variants of a block on the Blocks screen are picked from a dropdown, one line however many there are (STUDIO-511)

### Fixed
- Saving or publishing a page in AEM works in a project that has its own model set. Before, eds refused the model and the page wasn't saved (STUDIO-569)
- A site whose production has its own Edge Delivery site: the preview after a saved text, the Live link, and the page previews, the wait for the code and the check in Releases use that site once it is set as the live environment. They went to the site named after the repository (STUDIO-561)
- A draft's review is free again when a change ends. Before, the first change kept it busy until the draft was opened again, so a later message only waited and never started (STUDIO-564)
- On macOS the studio's window and its Dock icon no longer vanish right after the app starts. The agents palette still shows on every desktop and above full screen apps while the studio is minimized (STUDIO-559)
- A file in the studio's folder that can't be read (chats, notes, comments, changes, releases, paired devices, settings, the agents' history) is kept beside itself as `<name>.unreadable-<time>` and named in the log, instead of being written over by the next save. Releases that end together are both kept (STUDIO-554)
- On the site's guide page a click on Download goes straight to the installer again. The page's script stopped early there (STUDIO-546)
- The site no longer scrolls sideways on a phone where the cube's orbit is wider than the screen (STUDIO-533)
- A debug screenshot no longer ships among a release's files (STUDIO-506)

## [0.4.14] - 2026-12-27

### Added
- Project settings has a Performance section for the site's RUM data. Site lists the domains to pick from: the project's production domain, the repository on aem.live and aem.page, and Another domain to type one, each with where it comes from. The RUM domain key is saved there like the other tokens, with Remove. Needs aem-eds-kit 0.4.159 (STUDIO-491)
- RUM Explorer, on Performance and in Project settings, opens Adobe's own dashboard for the site's domain. The domain key is never part of the link (STUDIO-491)
- Status on a card of the Work board: pick a column to move the card by hand. It is kept as a `status: …` label on GitHub and wins over the board's own sorting until Back to automatic. Done closes an issue (STUDIO-501)
- Estimate and Log time on a card. Type an estimate, or Suggest asks the agent, which reads the card and the code and answers with a range and why. Log time takes hours with a note. Both live in one comment the studio keeps on the issue or pull request, so the team sees them on GitHub. Tiles and rows show the time against the estimate (STUDIO-501)
- Estimates learn from the project: finished cards with their estimate and real time go to the agent's next suggestion, and a card says how past estimates held (STUDIO-501)
- A card opened from the Work board goes to the chat: Ask in chat starts a new chat with the issue or pull request attached. Copy link copies its GitHub address, and Copy as text the title, the link, the status and the description (STUDIO-493)
- A click on a card of the Work board opens it on the whole screen, at its own address: the description, and beside it the status, who it waits for, the checks, QA's screenshot, Open on GitHub and Preview. The card itself no longer links out or shows the screenshot (STUDIO-493)
- Board and List on the Work board: tiles in columns, or one row per card under each column's name. The choice is kept on the device (STUDIO-493)
- QA adds their own screenshots and files to a report: paste, drop or attach them in the Select box, up to four next to the element's own screenshot. They go to GitHub, Jira or Azure DevOps with the report (STUDIO-499)
- Jira shows a new issue's images in its description, not only as attachments, for a QA report and for a Manager's new issue (STUDIO-499)
- New issue on the Manager's Home has four types with their own icons: Epic is new, next to Feature, Bug and Task. An epic is an Epic in Jira and Azure DevOps, and an issue with the `epic` label on GitHub (STUDIO-487)
- Issue templates: each type has its sections with a hint under each, and rules for the agent. Templates, in the New issue form, changes them for the project, so every issue of a type reads the same (STUDIO-487)
- Improve writing: write a few words under the template's headings and the agent rewrites them to the template and completes them from the project. What it added or changed is marked green, with Undo and Keep, and three quick requests sit under the text (STUDIO-487)
- Send to: a new issue goes to GitHub, the tracker and Slack, one or several at once. Slack gets the title and the links, through a webhook saved in Project settings (STUDIO-487)
- Ask the chat about code selected on the Code screen. A message box opens under the editor with the file and lines attached, and the answer and a proposed change come there too. Close turns it off, and Ask the chat at the foot of the editor turns it on again. The conversation is also in Chat (STUDIO-482)
- The branch's name on the Code screen is a button. It lists the branches on this computer and the ones only on GitHub, with a search, and New branch starts one from the default branch or the current one. Files that aren't committed come along. When the other branch would overwrite one, nothing changes and the screen names the file (STUDIO-479)
- New folder on the Code screen, and moving files and folders: drag them onto a folder, with an Undo, or use Rename and Move to in their menu (right click or the three dots). Names are typed in the tree, open tabs follow a moved file, and a move never lands on something that is there already. Relative imports aren't changed (STUDIO-484)
- To release, a column on the Work board between QA and Done: pull requests labelled `qa-passed` that nothing holds back, and requests to publish a page, which were under Prepared. The new DevOps filter shows To release and Done (STUDIO-480)
- Icons on Setup: Show opens every picture in the project's `icons/` (SVG, PNG and the rest) with its name under it, on a light or a dark background, with a search. A picture opens its file on the Code screen (STUDIO-495)

### Changed
- The RUM domain and key moved from the Performance tab to Project settings. The tab explains what they are for and opens the settings on that section (STUDIO-491)
- Each of the recent chats in the side menu has the chat icon, orange on the open one (STUDIO-503)
- Analytics and setup is two screens in the Site group. Analytics has the tags, what every page sends and the events blocks push, in three groups with a line on each, under a strip with the GTM container and the counts. Setup has how the site is built, one fact a row with what it is and a link to where it lives: the editor, Blocks, `styles.css`. It also says how many blocks have no preview and counts the Universal Editor filters. Fonts are listed by name, with the fallback faces counted. Custom events is now Events in code. Old links to the screen open Analytics (STUDIO-495)
- Work board texts say what is really there. Prepared is now To do (every open issue without a pull request) and PR review is Code review. Each column's line says what it holds, and an empty one says what is missing. A card names its reviewer or assignee, an issue nobody took says Unassigned, and failed checks get a tag next to the red dot (STUDIO-493)
- The Work board only shows the work: Publish on a publish request and Open Releases are gone from it. Pages and pull requests go live from Releases (STUDIO-493)
- Drafts in review has its own icon, a page with a magnifier, also next to a draft in the chat (STUDIO-497)
- New issue is one screen: the description starts with the template's headings, and Create works without the agent too (STUDIO-487)
- The Work board's columns share one height and their cards start on one line. The Developer filter is now DEV, as in the role picker (STUDIO-480)

### Removed
- The "Last 30 days" line on Analytics and setup. The same numbers are on the Manager's Home and in the agents palette (STUDIO-495)

### Fixed
- A yes in words, sent while a new chat's first answer is still being written, starts the change it accepts. It was marked as accepted and nothing ran (STUDIO-489)
- The attach button in New issue and the text next to Copy the report line up (STUDIO-487)
- The right-click menu in the editor on the Code screen has a background again, in the studio's colors, so its items no longer lie over the code (STUDIO-477)

## [0.4.13] - 2026-12-26

### Added
- Performance starts with a verdict for the site, such as "LCP needs work", and shows LCP, INP and CLS each on a scale against Google's thresholds. What to fix lists the biggest win first: a vital that isn't good with its slowest page, a third party that runs too early, a page that falls out of a good vital. Each has a button to the page or to the function in Code (STUDIO-474)
- A function under What runs when opens on the Code screen at the line that defines it. A link to a file on the Code screen can name a line. Needs aem-eds-kit 0.4.157 (STUDIO-474)
- DevOps, a role for the person who releases, and Releases, a screen for everyone. It lists the pull requests and pages that are ready to go live and says what holds the rest back. Pick what goes out: the studio merges the code, waits for it on the live site, publishes the pages and checks that they open, that their blocks and scripts work and that they aren't slower than before. It stops at the first step that fails, and each release keeps its steps and notes. Needs aem-eds-kit 0.4.152 (STUDIO-452)
- Changes on the Code screen has two lists, Staged changes and Changes, the same ones as in VS Code and git. Plus stages a file, minus unstages it, and the button on a list's heading does it for all. A file staged and then edited again is in both, each with its own diff. A commit takes what is staged, or all changes when nothing is (STUDIO-448)
- Linked repositories in Project settings: the other repositories a project works with, such as a shared block library or the service it calls, from GitHub or a folder on this computer, each with a line on what it is for. The chat's agent can read them and says which one needs a change, and it changes only the open project. The side menu and All projects show what a project works with. Needs aem-eds-kit 0.4.151 (STUDIO-447)
- Files on the Code screen have an icon for their type (CSS, HTML, JavaScript, TypeScript, JSON, Markdown, YAML, images, fonts and more), in the tree, on the open tabs and in Changes (STUDIO-439)

### Changed
- The form for the RUM domain and key on Performance says what they are for, and the domain is shown as typed instead of as dots. The settings are behind a gear (STUDIO-474)

### Fixed
- A block build that fails because the agent isn't signed in says so above its log, with the sign-in button, and leaves the log folded. It also knows the agent's "Authentication error" (STUDIO-472)
- The Code screen leaves the studio's own working files (`tmp/eds-cli`) out of Changes, and a commit of all changes doesn't take them, also in a project that doesn't ignore `tmp/` (STUDIO-472)
- The Work board fits its five columns in a 1280px window, and a long page path on Publish wraps (STUDIO-472)
- Releases and the DevOps Home say in a calm note that a project's folder has no GitHub repository, as the Work board does, instead of a red error (STUDIO-472)
- The summary tiles on Analytics and setup wrap their text instead of cutting it (STUDIO-472)
- Templates says that it previews a layout and doesn't create pages yet. Setup points to Connections for the Figma token (STUDIO-472)
- The preview on the Blocks screen is as tall as the block, in every variant and on every device, instead of cutting it off in a short window. The list of blocks and what Select picked stay in sight while you scroll (STUDIO-458)
- A block whose scripts reach a commerce drop-in shows in the preview instead of "The block's script stopped". Needs aem-eds-kit 0.4.155 (STUDIO-458)
- A role's tour keeps its note inside the window. A part below the fold is scrolled into view first, a long list gets the note over its foot instead of far under it, and the ring stops at the project's sticky header. The note also slides from one step to the next instead of jumping (STUDIO-450)
- A running release counts as work. Quitting and Restart to update ask before they stop it halfway, and with the window closed the app stays until the release ends (STUDIO-461)
- Releases holds back a pull request whose latest review asks for changes, also in a repository whose rules don't need a review (STUDIO-462)
- Two settings saved at the same moment are both kept, and so are two changes to a project. One of them could fail with an error or be lost (STUDIO-463)
- A pull request that opened is no longer shown as an error when GitHub refuses the assignee or a reviewer, and a page that is live no longer counts as a failed publish when its request can't be closed. Each says what is left to do, and a release goes on (STUDIO-464)
- Another program on the computer can no longer use the studio's local server to change files, pair a device, merge or publish. Only the app's own window has the key, new on every start. Started from a terminal, the studio opens through a link that works once (STUDIO-465)

### Changed
- In the template builder a block's variant is picked from a list of the block's own variants instead of typed. The list is off for a block without variants. Needs aem-eds-kit 0.4.153 (STUDIO-457)
- Shorter texts across the app: the line under each screen's title, empty states, settings, dialogs, the role tours and the setup guide. Warnings before a step that can't be undone stay (STUDIO-455)
- The side menu is easier to read. Every screen of the project is in view at once in a window 800px tall, in brighter text and with no indentation, and the open one stands out. The last three chats and the open one are below the screens, the rest under Show all, and the pull requests are under them (STUDIO-442)
- The side menu names only the open project, on top. Switch project leads to All projects (STUDIO-442)
- The logo and the title of the window or browser tab say AEM EDS Studio, the app's own name, instead of aem-eds-studio (STUDIO-444)
- While a project is open, the agents palette, in the app and on the desktop, calls work elsewhere "Another project", so another client's name stays off a shared screen (STUDIO-441)

## [0.4.12] - 2026-12-25

### Added
- What to test, in the box of an element picked with Select. Add your own scenarios and edge cases, or press Suggest and the agent reads the block and proposes some for the problem you described. The ticked ones go into the GitHub issue, or the Bug in Jira or Azure DevOps, as a list to check after the fix. Needs aem-eds-kit 0.4.150 (STUDIO-434)
- Select on the Blocks screen: click an element of a block to see its size, font, colours, margin and padding, as in DevTools, save its picture or report what's wrong, in the variant and on the device shown. Needs aem-eds-kit 0.4.149 (STUDIO-432)
- The template builder is easier to use. The page's preview stays in sight and is larger, and a desktop one is laid out 1280px wide, so it no longer shows the phone layout. A block opens to its starting content and variant right under it. The block list has a search and groups blocks that share a first word. Undo and Redo (Ctrl+Z) take a change back, and a line says when everything is saved. A menu on each template renames, duplicates or deletes it (STUDIO-436)
- Click a block on the Blocks screen to see it next to the list, in every variant at once or one of them, on desktop, tablet and mobile, with sample text and a placeholder where a picture is missing. New window opens it alone, Code opens its file. A block that needs the store, belongs to the whole page or shows nothing says why, with a link to a page that has it. Needs aem-eds-kit 0.4.148 (STUDIO-427)
- Ask in the chat for a new text on a page kept in AEM. The card shows it before and after, Accept saves it in AEM with your own Adobe ID and previews the page, and Publish puts it live. Nothing is saved when someone changed the text meanwhile. The card opens the page in the Universal Editor and offers Sign in with Adobe when it is needed. Works with Claude Code and Codex on macOS, needs aem-eds-kit 0.4.145 and the Universal Editor link in Project settings (STUDIO-418)
- A note at the bottom of the side menu says when a new version is out, with a button to restart into it and a link to what's new. Closing it leaves a small Restart to update button. When an agent is working, the restart asks first, since it stops the work (STUDIO-422)
- Settings, Connections has Adobe Experience Manager with a Sign in with Adobe button. Adobe's own page opens in the browser, with no terminal, and the agent keeps the sign-in on this computer. It is the person's own Adobe ID, so AEM decides which pages they can change. Works with Claude Code and Codex, the agents Adobe accepts, on macOS (STUDIO-416)
- The chat can change any project file: a new block from a description or a script, styles, scripts, Universal Editor models. After your yes the agent works on a copy, and a card shows the changed files with their diff. Write in the chat to change it further, accept it as a pull request, or discard it. Your own files are never touched. Works with Claude Code and Codex, needs aem-eds-kit 0.4.140 (STUDIO-396)
- `.mjs` and `.cjs` files can be attached to a message (STUDIO-396)
- Code, a screen for developers in the Site group: the project's own files (the ones open in your editor) in a tree with what git says changed, and VS Code's editor with completions from the project's modules and custom properties, Find, and F12 to a definition. Edits are saved as you type. A file changed in another editor is read again, and a clash asks which version to keep (STUDIO-398)
- Changes on that screen show every file that isn't committed yet next to the last commit, also what was changed outside the studio. Pick the files, say what they do, and commit them on a branch or open the pull request. Undo puts a file back to the last commit (STUDIO-398)
- Work, Site and Studio fold in the side menu, and stay as you left them. The open screen stays in view when its group is folded (STUDIO-399)

### Changed
- The Blocks list is names only, with Find a block above it. What to do with a block, its open draft and Analytics are above its preview (STUDIO-427)
- Templates is a list with a picture of the page each template makes, taken again when the template or its blocks change, and an icon until there is one. New template is a button by the title and asks for the name only when pressed. Needs aem-eds-kit 0.4.146 (STUDIO-426)
- Usage says agent instead of Claude Code when no plan limits are reported yet (STUDIO-420)
- A project opens on its chat, which is first in the side menu, with Home right after it (STUDIO-407)
- Getting started is no longer a panel on top of Home. The role's first steps are a short list in Help (STUDIO-407)
- The Blocks screen lists the blocks that need a look first, each with the reason (on no page, on many pages, rarely clicked, sends no events), then the ones that need nothing. Every block's numbers fold below the list. The Blocks card is gone from Analytics and setup, so blocks are listed in one place (STUDIO-409)
- New block from a design opens from a button next to the Blocks title, and from Home. The form asks for the block name, the agent and the model first, with the design link under them (STUDIO-409)
- A draft reads the same wherever it is listed. Home, Drafts in review, the Work board and a manager's list all say its version, how long ago and the changes asked, e.g. "v2 · 3 days ago · 1 change", with the same in review, issues and behind main tags. A row in Drafts in review has a Review button, and the square with the change count is gone (STUDIO-406)
- The side menu's foot is one line: the role, Settings and Help. Settings shows a dot when something waits to be set up. Every screen now fits a window 800px tall, and a phone shows more of the list (STUDIO-404)
- Usage is in the Studio group, under Agents, with its own icon. Project history is next to Project settings, and in the project's menu on a phone (STUDIO-404)
- The engine's version and the GitHub connection are no longer repeated in the side menu. Both are in Settings, under Setup, and a missing engine still shows its banner (STUDIO-404)
- Settings and Project settings open with a menu on the left (a strip of tabs on a phone) and one pane at a time, each setting a row in a card with its control on the right. Settings: General, Connections, Network access, Setup, Logs, About. Project settings: General, Content, Repository, Share, Remove. A close button in the corner replaces Done (STUDIO-414)
- Settings, General has "You work as", the same role as in the side menu. The preview port is saved when you leave the field (STUDIO-414)
- Project settings saves the agent, ticket key, tracker and content link with one Save changes, which says how many changes wait. Discard puts them back, and closing with changes asks first. Tokens keep their own Save (STUDIO-414)
- The roles are Manager, DEV, QA and Author, in that order on every screen: the side menu, the first-run question, Help and the tours. A role picked in an earlier version stays picked (STUDIO-412)
- Overview's Blocks card counts the blocks with nothing to do instead of naming each one. When neither the site's pages nor RUM can be read, it says the blocks are not checked yet and links to Performance (STUDIO-402)

### Fixed
- The studio writes a project's chats only when something in them changed (STUDIO-434)
- In development, the web server no longer passes the page's own `api.ts` on to the studio server, which left the page blank (STUDIO-436)
- A new template with a name that is taken no longer replaces the old one: the dialog says the name exists (STUDIO-426)
- The desktop app builds on macOS and Windows again (STUDIO-429)
- The Work board, or typing @ in the chat, no longer replaces the whole studio with "This device isn't paired" when GitHub is not connected. The board says to connect GitHub in Settings, and the rest of the studio keeps working (STUDIO-424)
- The desktop app no longer asks for your role and runs its tour at every launch. The role, the tours shown and the first steps done are kept in the studio's settings on the computer, so a restart, an update or another project doesn't ask again. A tour still opens by hand from Help (STUDIO-407)
- A yes written after a proposal already ran with its check no longer runs it a second time (STUDIO-396)

## [0.4.11] - 2026-12-23

### Changed
- Releases carry the macOS app only for now. Windows is still built and tested (STUDIO-387)
- Only 0.4.10 and later can be downloaded: the older releases are deleted, their tags stay (STUDIO-389)
- The README's screenshots show the current app, with the side menu and roles (STUDIO-391)

### Fixed
- The macOS app no longer asks for the keychain password when it opens after an unsigned version. On a Mac, tokens saved in 0.4.10 or earlier are not carried over: sign in to GitHub again and enter the others (Figma, Jira or Azure DevOps, DA, AEM, the RUM key) once more. Later updates keep them (STUDIO-393)

## [0.4.10] - 2026-12-22

### Added
- A tour for each role (Developer, QA, Manager, Content author): it starts once the role is picked, and its notes point at the parts of Home and the side menu they are about (STUDIO-383)
- Getting started on Home: the role's first steps, each ticked when you do it, with Show me around to take the tour again (STUDIO-383)
- Help lists every role's tour and the setup guide. The guide shown at the first launch keeps to setup: the agent and the first project (STUDIO-383)

### Changed
- A project has one navigation: the side menu lists every screen in the same order for every role (Home, Chat, then Work, Site and Studio), with the drafts in review and the agents at work counted. The tab row and More are gone (STUDIO-381)
- A project opens on Home, the role's own screen. Report, To check and Blocks to use are now Home for a Manager, QA and a Content author, and a Developer gets one too: the drafts to review and the agents working now (STUDIO-381)
- Every screen has a title and a line on what it is for. Overview is named Analytics and setup, Drafts is Drafts in review (STUDIO-381)
- Settings, Usage, Project history and Help carry their names in the side menu, which keeps them in view while the list of screens scrolls (STUDIO-381)
- Settings opens by itself at launch only when something required is missing. A recommended item, such as GitHub, shows as a count on Settings (STUDIO-381)
- The macOS app is signed and notarised by Apple, so it opens without *Open Anyway* and updates itself. Coming from an unsigned version, download the new `.dmg` once (STUDIO-117)

## [0.4.9] - 2026-12-22

### Changed
- Contributing: a `pre-push` hook runs lint, typecheck and the tests before every push, and the desktop build runs on a pull request only when packaging can change (STUDIO-370)
- Needs `aem-eds-kit` 0.4.138 or newer. A block is put back after its agent was stopped, agents write only in the block's folder, and commands run from their full path (STUDIO-378)
- Dependencies are up to date, with fixes for the known advisories in `cross-spawn` and `fast-xml-parser` (STUDIO-378)

### Fixed
- Stop, the time limit and closing the studio end the agent too on Windows, not only `eds`. A process that ignores the stop is ended after 10 seconds, so its block doesn't stay locked (STUDIO-376)
- Finished listings and previews are forgotten after a minute, and agent runs past the latest 200, so the studio's memory and what the board reads every few seconds stop growing (STUDIO-376)
- A chat thread no longer locks up when the agent can't start, or when the studio closes at that moment: the answer says what happened, and the next message is answered (STUDIO-374)
- Approving a proposal twice in a row starts one job, and two previews opened at once leave one running (STUDIO-374)
- The review finds the open pull request of a ticket's branch, e.g. `feature/STUDIO-1`, after a reload. Opening it again returns the one that is open without running the agent a second time (STUDIO-374)

## [0.4.8] - 2026-12-17

### Added
- **Only developers approve. Project settings' Who can merge checks the default branch on GitHub: a pull request, approvals, code owner review, required checks, force push and deletion. Publish uses your own AEM token, set in Project settings and kept in the keychain, so your role on the site decides. Without the publish role the change card offers Ask a developer to publish, which opens a `publish-request` issue, and a developer publishes it from the Work board, which closes the issue with the live link. Engine aem-eds-kit 0.4.134** (STUDIO-365)

### Added
- **A Content author changes the site's pages from the chat, in a DA project. The agent proposes the change, Show the change has it made with each changed section before and after, Accept writes the page to DA and previews it, and Publish puts it live. The DA token is set in Project settings and kept in the keychain. Engine aem-eds-kit 0.4.131** (STUDIO-359)

### Changed
- **Every role starts on the chat, shaped for it: its own heading and suggestions, and an agent told who it is talking to, so a Manager hears about progress and size, QA about what to test and where, and a Content author about blocks and their tables, with no code. The role's own screen comes right after Chat** (STUDIO-357)
- The role is picked from "You work as" in the side menu, a dropdown, instead of the switch in each project's header and the phone menu. Picking one opens the role's first screen (STUDIO-355)

### Added
- **New issue: attach screenshots and files (paste, drop or pick: images, PDF, text), which the agent reads and Create sends along, as Jira or Azure DevOps attachments or linked from the GitHub issue. Select a sentence in the agent's text to ask for a change to just that part. The text is edited in a rich text editor (headings, bold, code, bullet, numbered and check lists, what GitHub, Jira and Azure DevOps all show) instead of Markdown, and the buttons are icons. Engine aem-eds-kit 0.4.129** (STUDIO-353)

### Added
- **New issue: ask the agent to change the text it wrote, in plain words (add a step for tablets, make it shorter, split it into two tasks), as many times as you like before you press Create. Engine aem-eds-kit 0.4.128** (STUDIO-351)

### Added
- **New issue on the Manager's Report: a Feature, Bug or Task from a few notes and, if picked, the block it is about with the pages it is on. The agent writes the issue, you read and edit it, and only Create opens it, in Jira or Azure DevOps when the project has a tracker, else on GitHub. Engine aem-eds-kit 0.4.127** (STUDIO-349)

### Changed
- Performance is among the Developer's and QA's tabs, and under More for a Manager, whose Report keeps the site's health (STUDIO-347)

### Added
- **Templates: build a page template by ordering its sections and blocks (drag and drop, a style per section, a variant per block), set each block's starting content from its Universal Editor fields, and see the whole page live with the project's own blocks and the site's header and footer, on desktop or phone. Saving to AEM comes next** (STUDIO-345)

### Added
- **Every pull request the studio opens ends with What to test: the blocks it changes with the pages they are on, linked on the branch's preview, shared code that reaches every page, and authoring changes to check in the Universal Editor. Engine aem-eds-kit 0.4.126** (STUDIO-343)

### Added
- **Overview's Blocks card says what to do per block, for estimating QA and development work: a block on no page can go, one on many pages needs wide testing, one seen a lot is rarely clicked, one sends no events (with Add analytics). Every block's pages, views, click rate, event and last change are folded under All blocks. Engine aem-eds-kit 0.4.121** (STUDIO-341)

### Fixed
- A new draft from the bundled sample design works again: the agent could not read a design file outside the project, so no draft was made. Engine aem-eds-kit 0.4.120 (STUDIO-339)
- Overview's page_meta and Your events cards have room inside, instead of their text and fields touching the card's edges (STUDIO-337)
- Overview's cards all start folded, so the page opens short (STUDIO-335)

### Changed
- **The role question is a popup. The first time a project opens, it asks what you do with a picture and a line for each role, and Confirm opens your screen** (STUDIO-333)

### Removed
- Overview's Setup card, a list of the standard files the project has with nothing to do about them (STUDIO-331)

### Changed
- Dependencies checked for vulnerabilities: `pnpm audit --prod` finds none in what the app ships. electron-builder's build tooling now uses minimatch 11.0.1, which fixes a moderate advisory, and CI uses pnpm/action-setup 6. The one finding left is picomatch's ReDoS advisory in build tooling, which has no fixed version yet and needs an attacker's own glob (STUDIO-329)

### Added
- **A go-live check in Performance. Check the CDN tests the site's domain against Adobe's BYO CDN and go-live guides: the HTTPS redirect, the Age and X-Robots-Tag headers, query parameters, robots.txt, the sitemap, a real 404, the favicon, compression and the www or apex redirect, each with how to fix it. Engine aem-eds-kit 0.4.116** (STUDIO-327)

### Added
- **Roles. Each person picks Manager, QA, Developer or Content author, once on this device and then at the top right, and the project opens on their screen with their tabs first. Manager: the last 30 days, what waits on someone, the site's health and Copy the report. QA: the drafts to check with Check into the review, and the pages with problems. Content author: the site's blocks with Copy the table, pages to fix and what's coming. A developer starts on the chat as before. Every other tab is under More, nothing is locked** (STUDIO-324)

### Added
- **Custom events. The page event is yours: its name, and every field, starting from the default, GA4 or the Adobe Client Data Layer. A dot nests a field, and Built in reads the path, title, language, environment, referrer, timestamp or host. Your events, a new card in Overview, defines the events blocks push, with fields read from an attribute, an element's text, the block's position, the link, a page event field or a fixed value. Saving one writes every block that pushes it, as a pull request on GitHub. A block's Analytics suggests your events and adds clicks on one element. Engine aem-eds-kit 0.4.115** (STUDIO-323)

### Changed
- **Performance keeps the RUM domain and key out of sight. The setup is one short line, and once set the fields sit behind a closed-eye button in the bar, shown as dots with an eye each. A saved key never comes back to the page. In the sidebar a pull request title gets two lines, and its tooltip shows all of it** (STUDIO-321)

### Added
- **Overview shows where GTM's container ID comes from: the sheet in the content tree (DA, SharePoint or AEM Sites), the ID it holds on the live site, and Edit in DA. It warns when the sheet has no gtm-id row, since GTM then doesn't load. Engine aem-eds-kit 0.4.114** (STUDIO-319)

### Added
- **Jira or Azure DevOps as the project's tracker, in Project settings. Report in the review's Select opens a Bug there with what's wrong, the element's values and the screenshot attached, and a draft on feature/STUDIO-12 links to STUDIO-12 (or work item 12). The token is kept in the system keychain per project** (STUDIO-317)
- **What the studio saved, in numbers. Overview has a "Last 30 days" line: blocks accepted, how many at their first version, versions each, the median time from first version to accepted, minutes of agent work and the API-equivalent cost. The agents palette shows today's runs, minutes and cost across projects** (STUDIO-314)

### Added
- **A Performance tab. Core Web Vitals from the site's RUM data: LCP, INP and CLS at the 75th percentile with the share of good, needs work and poor page views, for mobile or desktop over 7 or 30 days, and the pages to look at first. The site's domain and RUM domain key are set once in the tab, and the key is kept in the system keychain. Under it, what runs in each loading phase (eager, lazy, delayed) with the file each step comes from, and a warning for a third party that slows the page down** (STUDIO-313)

### Added
- **page_meta in Overview. Add your own properties to the event every page pushes before GTM and GA load, each from page metadata, a URL part, a query parameter, a fixed value or a function you describe in words, with required and allowed values for metadata, and see what a sample page pushes. Save writes `.edsrc.json` and the scripts in one run, the agent writes each new function, and on a GitHub project it goes on its own branch with a pull request. Check pages lists the published pages that miss a required value or hold one that isn't allowed, with Edit in DA. Engine aem-eds-kit 0.4.112** (STUDIO-311)

### Changed
- **The picked element's box, tidied: its values in three groups (Box, Type, Colour), the text with the chat's send arrow, Screenshot and Report to GitHub under it, and a close button in the corner instead of Cancel** (STUDIO-309)

### Added
- **Report to GitHub from Select. A picked element's box has Report to GitHub: what you wrote becomes an issue on the project's repository with the block, the element, the device, the draft's aem.page link, a table of its values and its screenshot. The screenshot is committed to a `qa-screenshots` branch that is never merged, so main stays clean. The text gets its own line in the box, with its buttons under it** (STUDIO-306)

### Added
- **Select shows what DevTools shows, for QA. Hovering the preview draws the element's margin (orange), padding (green) and content (blue) with its size and font size. A picked element shows its size, font (family, size, line height, weight), colour and background with swatches, margin, padding and radius, and Screenshot saves it at the device's width with its box and values drawn on. Engine aem-eds-kit 0.4.109, which also takes a draft's images from the site** (STUDIO-304)

### Added
- **Edit content in DA or the Universal Editor. Project settings → Content takes where authors edit the site's pages: for a DA site the link is found from the repository (its content.da.live mountpoint, or the GitHub repository when there's no fstab.yaml yet), a Universal Editor link is pasted. The studio checks the link is on da.live, or on experience.adobe.com or an AEM author, and warns when the repository looks like the other kind. "Edit content in DA ↗" (or UE) sits next to Project settings, in the phone's sections menu and as a pencil in the review's address bar, and the link travels with the project's settings file** (STUDIO-302)

### Changed
- **The review's box works like the chat. Enter sends the change to the agent at once and the preview reloads when it's done. A message written while a change runs waits under the box and goes next. The + and Apply changes are gone, a send arrow stays, and what you write about an element picked with Select is sent the same way. A change to the draft started in the chat also reloads the review's preview when it ends** (STUDIO-300)

### Changed
- **On a phone the studio is a chat. A project opens under one slim bar: ☰ for the projects and threads, the project's name for its sections (Overview, Blocks, Drafts, Work board, Agents, Project settings) and + for a new thread. The studio's header, the project's header and tabs, the thread's title and the agents palette step aside. A review is one row (back, the name with its status under it, delete, Accept) over the preview's Select, Undo and Copy as icons, and shows the phone view with no device buttons, preview address or device caption** (STUDIO-296)
- **An agent run's log starts folded: its header with the status and, under it, the log's newest line, so you see what the agent is doing now. A tap opens the whole log. "Hide log" is gone and "Copy log" shows while the log is open. A failed run opens by itself so its reason shows, and the Agents tab keeps logs open** (STUDIO-298)

### Fixed
- **Copy for Document Authoring copies the whole block. For a block with no sample content (e.g. a hero already in `blocks/`) the agent first writes its texts, kept with the draft, and each image becomes "[Add your image here]" to replace with your own. The copy icon spins while that runs. Engine aem-eds-kit 0.4.106** (STUDIO-294)

### Added
- **Copy for Document Authoring: an icon at the right end of the review's address bar copies the draft as the table an author pastes into a document (da.live, Word, Google Docs): the block's name on top, then its rows and cells with the sample content, as HTML and plain text. Engine aem-eds-kit 0.4.101** (STUDIO-278)
- **Pick a block's analytics by clicking. Analytics on a block (Overview and Blocks) asks what to track, each under its event name: clicks on links and buttons, form submits, the block coming into view; where it goes: `dataLayer`, `adobeDataLayer`, another layer, or GTM's `trackEvent`; and whether other scripts hear it as DOM events. It becomes the draft's next version (on the ticket's branch when the project uses tickets), so you review it and accept it into a pull request. Needs aem-eds-kit 0.4.96** (STUDIO-250)
- **Overview: a project's new tab says what it already has, read by `eds inspect`: document-based or Universal Editor and the content source; its blocks (JS, CSS, UE model, preview) and UE components; the third parties it loads (tag managers, analytics, consent, chat, video, fonts…); its analytics: data layer events, page metadata read, custom events, RUM checkpoints and GTM / GA4 / Adobe Launch IDs; its setup and styles. Each finding names the files it was found in. Needs aem-eds-kit 0.4.94** (STUDIO-248)
- **Drafts on your tickets' branches. Project settings → Ticket branches takes your tickets' key (e.g. `STUDIO`); then, in a GitHub project, a draft starts only with its ticket: the New block form asks Feature or Bug and the number, and so does a change proposed in the chat for a block with no draft yet (also after a yes in words). Its versions, aem.page preview and pull request use `feature/STUDIO-1` or `bug/STUDIO-2`. Without a key, drafts stay on `draft/<name>`. Engine aem-eds-kit 0.4.93** (STUDIO-246)
- **The studio's own logs, to see whether it works. The server and the desktop app write what they do and what goes wrong (start, every agent run with how it ended and how long it took, API errors, failed GitHub calls, updates, crashes and errors in the page) to `~/.aem-eds-studio/logs/studio.log`, rotated at 2 MB with three files kept; tokens are masked. Settings → Logs shows the latest lines live, filtered to warnings or errors if you like, with Copy and, in the desktop app, Show log files** (STUDIO-234)
- **Working agents at a glance. Outside a draft's review, a small palette in the bottom-right corner says how many agents are working (just above the chat's message box) and opens to list them across projects, with a link to each one's log; one that finished or failed stays there for 10 minutes until you tick it off. The desktop app also puts it on the desktop, always on top, in the corner chosen in Settings → Agents on the desktop (or Off). It stays while the app's window is closed: the app keeps running while an agent works or the palette has something to show, and clicking an agent opens the app on its log. Right-click it to open the studio, hide it or quit. It replaces the running-jobs pill in the side menu** (STUDIO-225)
- **Settings → Preview port: the review's local preview runs on a port you choose (e.g. `127.0.0.1:4655`), so its address stays the same between reviews. When the port is taken, or left empty, any free port is used, as before** (STUDIO-221)
- **Review on the devices of Chrome's device toolbar, or on all three at once. Under each preview a menu picks the device: laptops (1280, 1440) and Full HD for desktop, iPad Mini, iPad Air, iPad Pro, Surface Pro 7 and Asus Zenbook Fold for tablet, iPhone SE, iPhone 12 Pro, iPhone 14 Pro Max, Pixel 7, Galaxy and Surface Duo for mobile, remembered per kind. **All** shows desktop, tablet and mobile side by side at one scale, with the side menu out of the way for room** (STUDIO-219)
- **Say yes in words. With a proposal under the last answer, writing "yes", "tak", "ok" or "do it" (any language) runs exactly that proposal: a change starts at once, its progress under the answer, and a new block opens its form. "Yes, but bigger" gets a changed proposal instead, and anything else greys it out. The proposal's button is now a small round check, for those who'd rather click. Only the proposal on screen can run this way: the agent can't invent an action and run it. Engine aem-eds-kit 0.4.85** (STUDIO-192)
- **`@` in the message box points at things in the project: an open draft, a block in `blocks/`, an issue or pull request from the work board, or a piece of agent work from the Agents tab. Typing `@` lists them (filtered as you type; arrows, Enter or Tab, Escape), and a pick goes along as a chip. The agent gets where to read a draft's rounds and comments or a block's files, an issue's description, a pull request's diff, and the end of an agent job's log ("why did this fail?")** (STUDIO-188)
- **Your role in a GitHub project, in its header: Developer (Write access or more: you can accept drafts) or Contributor (Triage or Read: you create, chat and review, and a developer accepts). In review, a contributor sees who accepts instead of the Accept button** (STUDIO-167)
- **HTTPS from anywhere through Tailscale. When Tailscale runs on the computer, Settings → Network access offers Tailscale HTTPS: the studio runs `tailscale serve`, the computer gets an address like `https://studio-mac.tail1234.ts.net` with a real certificate, and new pairing codes use it first. A guide, [docs/remote.md](docs/remote.md), covers Wi-Fi, Tailscale and revoking** (STUDIO-145)
- **Pair a phone or another computer. Settings → Network access has a switch (off by default) and "Pair a device", which shows a QR code and link for each address (Wi-Fi/LAN and Tailscale) that work once, for 5 minutes. The other device names itself and pairs. It can then use the chat, start or change drafts and review them, while what only the computer may do (adding or removing projects, project settings, accepting or discarding, settings and sign-ins) is left out of its pages. Paired devices are listed in Settings with Revoke; an unpaired device is told how to pair** (STUDIO-143)
- **Network access, step one of reaching the studio from a phone or another computer. A switch in Settings (off by default; the switch itself comes with pairing in the next step) opens a second listener on port 4610 for paired devices only. A device pairs once with a one-time code and then reads projects, threads and drafts, chats, and starts or changes a draft. Settings, every token, projects, accepting into the repository and managing devices stay on the computer. The studio keeps only a hash of each device's key, and a device can be revoked** (STUDIO-141)
- **Threads in the side menu show a small spinner while their agent answers, and an accent dot when an answer arrived that you haven't opened yet, so several chats can run at once without checking each one. What you've seen is kept on this computer** (STUDIO-139)

### Changed
- **Overview in folding cards, grouped as Code (blocks, setup), Integrations (third parties, tag IDs) and Analytics (data layer, custom events, page metadata, RUM). A folded card shows its count and what's in it; Blocks and Data layer start open, and what you open or close is remembered. On a phone the facts take two columns** (STUDIO-291)

- **The review's address bar is plain: the preview's host and port on the left, a link that opens it in the browser (the top bar's open icon goes), and Select, Undo and the copy icon on the right. The top bar keeps the title, devices, Accept and the trash** (STUDIO-290)

- **The README's tagline: anyone on the team takes a feature from idea to pull request, developers review and merge** (STUDIO-284)

- **CLAUDE.md holds the working rules agreed in review: propose before building, English only, no branch deletes or force-pushes, pnpm, the studio's own names in examples, plain punctuation** (STUDIO-288)

- **No em dashes anywhere in the studio (an empty cost shows as "-"), and `pnpm run lint` fails on a new one (`scripts/no-em-dash.mjs`)** (STUDIO-286)
- **Ticket examples use the studio's own key (`STUDIO`, `feature/STUDIO-1`, `bug/STUDIO-2`) instead of one team's project** (STUDIO-282)
- **A shorter README: one line per feature; the details are in `docs/architecture.md`** (STUDIO-280)
- **A draft is one working copy, without versions: no version picker or "from vN"; "Make vN" is Apply changes, with Undo for the last change, and Accept carries no number. Nothing reaches GitHub while a draft is reviewed: its branch and aem.page preview go up at Accept, as one commit, for the pull request. Drafts, the work board and @-mentions show how many changes a draft has had; Agents says "Change hero" and "changed". Engine aem-eds-kit 0.4.99** (STUDIO-276)
- **A pull request the studio opens starts with one to three sentences on what changed and, right under them, the Test URLs (Before / After); the rest of the description and the screenshots follow** (STUDIO-271)
- **An ordered Agents tab: every agent run has a number that never repeats (AG-142) and a name saying what it did ("Change hero → v3", "Track card-list → v2", "Answer in “Hero redesign”"). Runs are grouped by the block or chat thread they worked on, in Now / Today / Yesterday / Earlier, with filters (All, Working, Issues, Failed) and a search by name, ID or block; each row shows the agent, time, request, result and cost. The last 200 runs are kept in `~/.aem-eds-studio/jobs.json`, so the history outlives a restart** (STUDIO-269)
- **Engine aem-eds-kit 0.4.98: a draft version that fails its checks gets one repair round, one that still fails is kept as "ready with issues", and a change round writes a working `decorate` when the block's JS has none** (STUDIO-267)
- **The review's header stays put: Open pull request and Accept vN keep their label and show a spinner while they work (what they're doing is in the tooltip), and Reopen is an icon. Remove from studio, in project settings, has a trash icon** (STUDIO-265)
- **In the desktop app the agents palette shows only while the studio is in the background: in the corner of the screen when its window is minimized, hidden, closed or behind another app, and not at all while it's in front (no palette inside the window either). The browser keeps the in-page palette** (STUDIO-263)
- **A job's log folds: it's open and follows while the job runs, folds to one line (status, time, cost) once it's done, and stays open when it fails. Click its head, or Show log / Hide log, to open or fold it. In Agents, where you open a job to read it, it stays open** (STUDIO-259)
- **A tidier Drafts list: each draft shows a version badge, its name with what needs attention (issues, behind main), a quieter line with the version count, branch and last change cut to one line, and how long ago it changed. On a phone it keeps the name, count and time** (STUDIO-257)
- **The review is the preview, worked on like a page editor. The conversation is gone; **Select** in the bar outlines the element under the pointer with its name, a click asks what to change in it, and the change gets a numbered pin on the preview and a matching numbered chip above the message box (the box is for a change to the whole block). Make vN sends them all, each naming its element exactly (selector, text) and the device it was picked on, so the agent changes only that. A running change shows as one line. Needs aem-eds-kit 0.4.97** (STUDIO-191)
- **You decide when a draft's next version is made. In review, what you write under the preview no longer starts the agent at once: each change is added (Enter or +) to the conversation as "for v4", where it can be removed, and **Make v4** sends all of them to the agent in one go, from the version you pick. The changes are kept by the studio per draft, so they survive a restart and show on paired devices. A change you say yes to in the chat still starts at once** (STUDIO-242)
- **The studio is built with pnpm: `pnpm-lock.yaml` replaces `package-lock.json` (same versions), `packageManager` pins pnpm, and CI, the desktop builds and releases install with `pnpm install --frozen-lockfile`. `.npmrc` keeps a flat `node_modules` (`node-linker=hoisted`) so the app bundles aem-eds-kit as before. aem-eds-kit itself stays on npm** (STUDIO-238)
- **The review's conversation is a thread like the chat, with no boxes in boxes: your requests on the right, the agent's versions on the left beside the >_ mark ("v3 ready", issues), and a running change as one line saying what the agent does right now, with its full log a click away in Agents** (STUDIO-232)
- **The agents palette wears the studio's mark: the orange >_ tile, turning like the logo while agents work, with a badge for how many while they work and afterwards a dot in the colour of how the last one ended (green done, yellow stopped, red failed), the same dots as in its list, and under the headline what the latest is doing and where, on a dark glass card** (STUDIO-230)
- **The review shows the draft's conversation: every change asked for, from the review or from the chat, with the version it made, and a running change's live log last, wherever it was started. It folds to one line over the message box. Agents is a full-width list: clicking an agent opens its log right under it, with Stop, the review and Close** (STUDIO-224)
- **Open pull request asks who should review it: the repository's collaborators, with their avatars, to tick before it opens. The pull request is assigned to whoever opens it. The project's header (its name and tabs) stays at the top while the page scrolls. Settings says just `aem-eds-kit 0.4.88` for the engine and has a License section. A chat change's bubble turns grey once the change has started, so an accepted change no longer glows orange. A change asked for in the review shows its agent's log under the preview again and opens the new version when it ends (lost with the side panel)** (STUDIO-217)
- **An accepted draft can be reopened: Reopen in the review takes it back into review with its versions and branch, and its open pull request gets the next versions. When a draft's branch is behind the default branch, the review shows "3 behind · Update", which merges the newer commits into the branch and pushes it (the working tree is untouched); on a conflict nothing changes and the files are named. Drafts marks such a draft "3 behind main". Engine aem-eds-kit 0.4.88** (STUDIO-215)
- **The pull request a draft opens reads well. Open pull request has the agent write its title and an English description (Summary, Changes in review, How to check, never quoting the reviewers' notes), takes screenshots of the accepted version at each breakpoint with headless Chromium and commits them on the draft's branch (`blocks/<name>/__snapshots__/`, the baselines `eds block test` uses), and adds them as a table, plus the Test URLs (before on the default branch, after on the draft's branch, on aem.live) that the AEM PSI Check app reads. Without a browser for the screenshots the pull request still opens, and the review says why they're missing. Engine aem-eds-kit 0.4.87** (STUDIO-210)
- **After Accept, the review no longer shows some other pull request as if it were the draft's: only one opened from `draft/<name>` counts, so the pull request appears only after Open pull request. The review bar is leaner: no Full screen, the local preview opens from an icon, and the aem.page preview is a globe with "Live"** (STUDIO-208)
- **In a GitHub project a draft is a branch. Every new version (from a design, a chat change or a review comment) is pushed to `draft/<name>`, and the review shows **Live on aem.page**, a preview anyone can open (with the AEM Code Sync app on the repository). **Accept** makes the chosen version the branch's tip and opens a pull request from it with the review rounds as its description; the accepted draft links to it. The work board's Dev review is now **PR review** and holds pull requests only, so it matches the Pull requests panel; drafts stay in In progress until accepted. A local folder accepts into `blocks/` on a branch named in a small form under Accept. The review has no side panel any more: Accept, Open pull request and Discard sit in its bar, and changes are asked for in a message box under the preview, as in the chat, with the version to start from ("from v2") and the agent beside it; the next version's number counts from the latest, not the one under review. Engine aem-eds-kit 0.4.84** (STUDIO-205)
- **The review picks its version from one dropdown instead of a tab per version: "v4 · latest", opening the versions latest first, each with its review comment and an issues tag when the checks failed** (STUDIO-203)
- **Drafts are a full-width list with dividers: each row has the name, its latest version and count, the last review comment and the delete icon at the right. Blocks shows the New block from a design form at full width, and under it the blocks already in `blocks/`, each linking to its draft when one waits for review** (STUDIO-201)
- **The message box always sits at the bottom of the window, 16px above its edge, in a new thread as in a long one, and the last message keeps a clear gap above it instead of touching it** (STUDIO-198)
- **The side menu folds like an accordion: each project has a chevron that opens its Chat and threads (any project, not only the open one), and Chat folds its thread list. The open project starts unfolded; what you fold is remembered on this computer** (STUDIO-196)
- **The desktop app reads its tokens from the keychain one at a time and keeps them in memory once read, so an unsigned build on macOS asks for the keychain once at start instead of once per token (GitHub and Figma read together asked twice)** (STUDIO-193)
- **The project header is one compact line: the name with its source icon, a link to GitHub, the path behind a button, your role and the default agent, and Project settings at the top right; no more "GitHub" label and big title. A new chat fills what's left of the window and fits without scrolling (on a short window the welcome drops its description); the chat scrolls to the end only when the thread has messages, at once when you open it** (STUDIO-185)
- **An Agents tab beside Chat, Blocks, Drafts and Work board, with the number running: every piece of agent work in the project since the studio started (building or changing a block, answering in the chat, accepting, discarding), running first, with the agent, status and time; the picked one shows its live log, with Stop while it runs and a link to the review. The "running" pill in the side menu and the work board's running cards open the job there, instead of a draft that may not exist yet** (STUDIO-184)
- **The work board shows the studio's own work, not only GitHub's: a block being built or changed is a card in In progress (with the agent and how long, updating while it runs), and an open draft waits in Dev review, linking to its review. A project without GitHub still gets the board, with a one-line note instead of an empty box** (STUDIO-182)
- **The project header names the agent that answers by default (e.g. "Claude Code", the project's or the first one eds would use; also in the New block form's agent list, instead of "detected") and, under the title, the repository (a link) or the folder's name. The workspace path is hidden behind a small button that shows it with Copy. Drafts get their own tab beside Chat, Blocks and Work board, with the number waiting; Blocks keeps the New block form. The side menu lists only the project's chat and threads, no longer Blocks and Work board; the tabs stay on one line on a phone** (STUDIO-180)
- **A proposal is a bubble under the agent's answer: an accent mark (an arrow that nudges towards the yes now and then while it waits, still for reduced motion), what it does ("Change hero" with the request, or "Build footer-links" from the design's site) and the yes beside it, full width on a phone. No more bordered card with a "Proposed" label. Once the talk moves on (any message after it), the proposal greys out into a small quiet bubble with nothing to press** (STUDIO-177)
- **The chat changes a block already in `blocks/` straight away, no design needed: Yes on "Change hero: …" makes a draft from the block as it is and applies the change, with a link to the review. The card no longer offers to start an existing block from a design. Engine aem-eds-kit 0.4.83** (STUDIO-175)
- **The chat scrolls to the newest message after you send and when an answer arrives, above the floating message box. A proposal is a card only on the very last answer; once the talk moves on it is a line. Engine aem-eds-kit 0.4.82, whose `eds ask` proposes changes only to drafts that exist** (STUDIO-173)
- **Only the latest agent answer shows its proposal as a card; earlier proposals are a single muted line. The sparkle icon is a four-point star, no longer a ring of rays that read as a loading spinner** (STUDIO-171)
- **Yes on a proposed change runs it in the chat, with its progress under the proposal and a link to the review when it is done, instead of jumping to Review. When the draft it names doesn't exist (the agent named a block that has none), the card says so and offers to start that block from a design** (STUDIO-169)
- **A minimal agent choice in the message box: a chip named after the agent that will answer (e.g. Claude Code), whose small menu lists only the agents installed here that the studio can keep inside the project. Once an agent is picked, a Model chip appears beside it with that agent's models** (STUDIO-165)
- **The chat uses the project page directly, with no card around it. Claude Code's models are its current aliases (Fable, Opus, Sonnet, Haiku), with Default being the plan's own; Claude Code runs the latest version of the one picked, and the plan decides which can be used. The message box shows a scrollbar only once its text no longer fits** (STUDIO-163)
- **A shorter README with screenshots of the chat, the review and the studio on a phone** (STUDIO-161)
- **Deleting a thread or a draft, discarding a draft, removing a project or revoking a device asks in the studio's own dialog instead of the browser's: an icon, a short question ("Delete this thread?"), the item's name, one line on what happens, and Cancel or a red action. Focus starts on Cancel, and Escape cancels** (STUDIO-157)
- **A message box like Claude's. It floats at the bottom of the window over the conversation, starts at one line and grows as you write. Send is an up arrow; the Enter / Shift+Enter hints are gone. A + button adds images, files or a block from a design, and typing / lists commands: /block, /refine, /file, /agent, /new, /clear (arrows to move, Enter or Tab to run, Escape to close)** (STUDIO-159)
- **The agent can change in the middle of a chat thread: the Agent button stays in the message box, and the thread answers with the chosen agent and model from the next message on (default: the project's)** (STUDIO-155)
- **A wider Settings dialog (up to 780px), with Done kept at the bottom while its content scrolls** (STUDIO-153)
- **A paired device is named after itself: its model where the browser shares it (Chrome on Android, e.g. "Pixel 8 · Chrome"), else the kind of device and the browser ("iPhone · Safari", "Mac · Chrome"). An iPad that asks for desktop pages is still named iPad. The name stays editable** (STUDIO-151)
- **The agent's answers read as Markdown: tables, lists, headings, code blocks, links, bold and italic, built from React elements so nothing in an answer runs. Tables scroll sideways on a narrow screen, and inline code wraps cleanly. On a phone the agent's mark sits above its answer, which gets the full width, and the menu button is a 44px target** (STUDIO-149)
- **A new thread opens under the studio's own `>_` mark, its cursor blinking, instead of a sparkle in a glowing square that read as a loading spinner. While the agent works, its avatar plays the logo's animation on a loop (the flip, the > nudging, the blinking cursor) in place of the ring spinner** (STUDIO-147)
- **A more polished chat. A new thread opens on a welcome screen with four ways to start: build a block from a design, match a screenshot, ask what's in the project, or talk through a pull request. The message box grows as you write and shows the Enter and Shift+Enter keys; Send is a round button with a spinner while it sends. The agent's answers carry its >_ mark; while it works, a spinner shows how long it has taken. A thread shows placeholder lines while it opens. Motion stays off when the system asks for reduced motion** (STUDIO-137)

### Fixed
- **A run the studio no longer knows (it restarted since the run) no longer hangs on "Starting eds…": its card says so with a yellow dot, explains that the log is gone and that what it made is in Drafts, and offers Open the review** (STUDIO-274)
- **A change that made a version with issues reads "ready with issues" with a yellow dot (chat card, Agents, palette), keeps its log open and offers Open the review, instead of showing as failed with no way to the version** (STUDIO-261)
- **The desktop agents palette shows only while the studio is out of sight (minimized, hidden or closed), and goes away when the window comes back: with the studio in front, its own palette says the same** (STUDIO-255)
- **A chat proposal run with its check stays run: the thread records it on the answer (as it does for a yes in words), so the card shows the change's progress and stays grey when the chat is opened again, instead of turning orange with the check back. Running it twice starts nothing new** (STUDIO-253)
- **The review's conversation stays readable: a long request, such as a pasted CI log, folds to its first lines with Show all, in monospace when it reads like a log; and once a change has made its version, its running line goes instead of staying under it with the CLI's last hint. A change that failed says so, with its log** (STUDIO-244)
- **A draft's pull request no longer fails the project's own lint in CI: every new version runs through the project's `stylelint` and `eslint` with `--fix`, and what they can't fix shows as issues in the review. Engine aem-eds-kit 0.4.90** (STUDIO-240)
- **Accepting (or pushing a version of) a draft of a block that is already in `blocks/` failed with "Accept failed: (use -f to force removal)". Engine aem-eds-kit 0.4.89** (STUDIO-236)

## [0.4.7] - 2026-11-12

### Added
- **A chat is the project's first screen. Describe what you want in plain words or ask about the project; threads are listed under Chat in the side menu, each at its own address. Paste or drop images and text files, drag a pull request or another thread in from the side menu, and select text in any message to quote it, even into another thread. Keep writing while the agent answers: the messages wait and go to it together. When the agent proposes building a block or changing a draft, Yes sets it up, and nothing runs before that; Blocks opens the New block form right there. Each answer is one read-only `eds ask` turn, kept inside the project; engine aem-eds-kit 0.4.81** (STUDIO-126)
- **Switches in Settings for GitHub and automatic updates. GitHub off keeps the studio to local folders, with nothing sent to GitHub, and keeps the sign-in saved; with updates off, "Check for updates now" stays** (STUDIO-120)
- **Sign out of GitHub in Settings, with the signed-in account and where its token came from** (STUDIO-120)
- **The open project's pull requests in a folding section at the bottom of the sidebar, like VS Code's panels: a status dot each (green open, grey draft, purple merged, red closed), open ones first, merged and closed ones in Merged / archive** (STUDIO-124)

### Changed
- **Setup is a tab in Settings, and Guide an icon in the sidebar's corner next to Usage. A dot on the Settings icon shows when something needs setting up, and a missing requirement opens Settings on its Setup tab** (STUDIO-120)
- **A cleaner project page: the header says where the project comes from, its path and default agent; the block name, agent and model share a row; drafts show a count and fold the accepted ones away; project settings (default agent, export, remove) moved into a dialog behind the Project settings button** (STUDIO-122)

### Fixed
- **Setup: a Claude Code too old for `--restricted` is told to update (`claude update`), instead of being told to use Claude Code and offered its install command** (STUDIO-118)

## [0.4.6] - 2026-11-12

### Security
- **Connect GitHub reaches only the repositories you pick: the studio signs in through its GitHub App, which you install on just those repositories (Contents and pull requests: read and write; issues: read), instead of an OAuth App with access to every repository of the account. The token renews itself every 8 hours; "Choose repositories on GitHub" changes the pick. Connect GitHub again after updating** (STUDIO-110)

### Fixed
- **Connect GitHub shows what GitHub said when it refuses the sign-in (e.g. Device Flow not enabled), and names an unknown app instead of a bare "GitHub 404"** (STUDIO-112)

## [0.4.5] - 2026-11-12

### Security
- **The desktop app uses only the GitHub access it was given (Connect GitHub, or a token in Settings behind "Use a token instead"); it no longer picks up the GitHub CLI's token or GITHUB_TOKEN from the shell. The browser mode still reads GITHUB_TOKEN** (STUDIO-107)
- **Only the chosen project: the studio runs only agents kept inside it: Claude Code (`--restricted`), local models, and Codex in an OS sandbox on macOS and Linux. Cursor, and Codex on Windows, can't be, so they're greyed out in the agent list and the Setup window says why** (STUDIO-95)

### Changed
- **Node.js 22 or newer to run the studio in a browser (`npm start`), as the engine now needs it; the desktop app brings its own** (STUDIO-95)

### Added
- **Connect GitHub with GitHub's own sign-in: the studio's OAuth App is registered, so you enter a short code on github.com instead of pasting a token** (STUDIO-105)
- **Paste a GitHub token in Settings: GitHub checks it first, then the system keychain keeps it; GitHub works without registering an OAuth App** (STUDIO-103)
- **Usage window next to History: each plan's limits as the agent reports them (Claude Code's 5-hour and weekly: percent, reset time) and the tokens, cache and API value of the studio's runs, today, 7 and 30 days, per model; engine aem-eds-kit 0.4.79, which reports them** (STUDIO-101)
- **Settings and History in the corner of the sidebar: GitHub, a Figma token kept in the system keychain (handed to jobs, never shown again), the engine; the open project's commits, with blocks accepted in the studio marked** (STUDIO-99)
- **Read a Figma design from a PNG/SVG export: no API call, for free Figma plans** (STUDIO-93)

### Fixed
- **Setup no longer offers Connect GitHub in a build without GitHub sign-in; it offers a token in Settings, `gh auth login` or GITHUB_TOKEN instead** (STUDIO-103)
- **Engine aem-eds-kit 0.4.78: a round of changes can change the text, which lives in the block's preview content** (STUDIO-95)
- **Remove from studio works again; a failed removal says why** (STUDIO-97)

## [0.4.4] - 2026-11-12

### Changed
- **Biome 2 and TypeScript 7; the tutorial's step dots and two effects follow the new lint rules** (STUDIO-89)

### Removed
- **Leftovers: the old top bar's styles, an unused type and option, stale comments; the engine's minimum version in one place (0.4.69)** (STUDIO-83)

### Added
- **Setup window: what the studio still needs (engine, Git, an agent, GitHub, Figma token) and a fix for each; it opens by itself when something required is missing** (STUDIO-85)
- **Engine aem-eds-kit 0.4.69: the screenshot check uses Figma REST with a token (no MCP call), or the scraped page** (STUDIO-78)
- **Choose how the design is read: Figma through REST or MCP, other pages public or signed in** (STUDIO-76)
- **Delete a draft from the project's list** (STUDIO-74)

### Fixed
- **The screenshot check says what it costs (+1 REST or MCP call, or none for a scraped page) instead of "free"** (STUDIO-87)
- **The app quits right away even while the page is polling (the packaged smoke test hung on it)** (STUDIO-85)
- **Full screen preview works again** (STUDIO-72)

## [0.4.3] - 2026-11-09

### Changed
- **Agent sign-in with the provider (Anthropic, OpenAI) in the browser, without a terminal** (STUDIO-69)

## [0.4.2] - 2026-11-08

### Fixed
- **Dropdowns in the app's style; agent and model stack on a phone** (STUDIO-64)
- **Agent sign-in on macOS without asking to control Terminal** (STUDIO-62)

### Security
- **Electron 45 and patched dependencies** (STUDIO-53)
- **Window permissions denied, a Content Security Policy, a stricter file check in the UI server** (STUDIO-55)

### Changed
- **Clearer description: the desktop studio for aem-eds-kit** (STUDIO-66)
- **Current GitHub Actions; only the release job can write; Dependabot and CodeQL** (STUDIO-57)
- **Short README and CHANGELOG, with the tech stack** (STUDIO-50)

## [0.4.1] - 2026-11-08

### Fixed
- **The engine's name in the side menu** (STUDIO-48)
- **No keychain prompt at every launch on macOS** (STUDIO-46)

## [0.4.0] - 2026-11-08

### Added
- **First-run tutorial** (STUDIO-17)

### Changed
- **aem-eds-kit 0.4.63** (STUDIO-43)
- **One-click releases** (STUDIO-41)
- **Full width, with a side menu** (STUDIO-39)
- **README says how the studio and aem-eds-kit fit together** (STUDIO-34)
- **Release from Actions** (STUDIO-33)

### Fixed
- **Copying text in the desktop app** (STUDIO-37)
- **"Not logged in" from the agent** (STUDIO-37)

## [0.3.0] - 2026-11-07

### Added
- **Connect GitHub** (STUDIO-28)
- **In-app updates** (STUDIO-26)
- **Choose a local folder** (STUDIO-24)
- **Project settings import and export** (STUDIO-20)
- **Several projects at once** (STUDIO-20)
- **Work board** (STUDIO-18)
- **Devices and a collapsible review panel** (STUDIO-15)

### Changed
- **aem-eds-kit 0.4.62** (STUDIO-22)
- **README** (STUDIO-13, STUDIO-30)

## [0.2.0] - 2026-11-06

### Added
- **Projects** (STUDIO-1)
- **Drafts with review rounds** (STUDIO-1)
- **Local-only server** (STUDIO-1)
- **The engine is bundled** (STUDIO-3)
- **Desktop app only** (STUDIO-9)
- **Desktop app for macOS and Windows** (STUDIO-5)

### Changed
- **The aem-eds-kit look** (STUDIO-7)
- **Draft review fills the window** (STUDIO-7)

[Unreleased]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.17...main
[0.4.17]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.16...v0.4.17
[0.4.16]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.15...v0.4.16
[0.4.15]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.14...v0.4.15
[0.4.14]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.13...v0.4.14
[0.4.13]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.12...v0.4.13
[0.4.12]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.11...v0.4.12
[0.4.11]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.10...v0.4.11
[0.4.10]: https://github.com/piotrgodycki/edsx-studio/compare/f924d7d...v0.4.10
[0.4.9]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.8...f924d7d
[0.4.8]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.7...v0.4.8
[0.4.7]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.6...v0.4.7
[0.4.6]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.5...v0.4.6
[0.4.5]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.4...v0.4.5
[0.4.4]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.3...v0.4.4
[0.4.3]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.2...v0.4.3
[0.4.2]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/piotrgodycki/edsx-studio/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/piotrgodycki/edsx-studio/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/piotrgodycki/edsx-studio/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/piotrgodycki/edsx-studio/releases/tag/v0.2.0
