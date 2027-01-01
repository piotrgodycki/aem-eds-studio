<p align="center">
  <img src="docs/assets/icon.png" width="96" height="96" alt="EDSX Studio">
</p>

<h1 align="center">EDSX Studio</h1>

<p align="center">
  <b>For use with Adobe® Experience Manager software</b><br>
  Turn designs and plain words into blocks for Edge Delivery Services with your AI agent.<br>
  Anyone on the team takes a feature from idea to pull request. Developers review and merge. For macOS.
</p>

<p align="center">
  <a href="https://piotrgodycki.github.io/edsx-studio/"><img alt="Download for macOS (Apple Silicon)" src="https://img.shields.io/badge/macOS-Apple%20Silicon-ff5a36?style=for-the-badge&logo=apple&logoColor=white"></a>
  <a href="https://piotrgodycki.github.io/edsx-studio/"><img alt="Download for macOS (Intel)" src="https://img.shields.io/badge/macOS-Intel-1d1d1a?style=for-the-badge&logo=apple&logoColor=white"></a>
</p>

<p align="center">
  <a href="https://github.com/piotrgodycki/edsx-studio/releases"><img alt="Release" src="https://img.shields.io/github/v/release/piotrgodycki/edsx-studio?color=ff5a36"></a>
  <a href="https://github.com/piotrgodycki/edsx-studio/actions/workflows/desktop.yml"><img alt="Desktop build" src="https://github.com/piotrgodycki/edsx-studio/actions/workflows/desktop.yml/badge.svg"></a>
  <a href="https://www.npmjs.com/package/edsx-kit"><img alt="Engine: EDSX Kit" src="https://img.shields.io/npm/v/edsx-kit?label=engine%20EDSX%20Kit&color=1d1d1a"></a>
</p>

![A project: the side menu with every screen and the role, and the agent's answer about the blocks in the chat](docs/assets/chat.png)

Describe a block or paste a design link; your AI agent builds it, you review it, a developer accepts it. Engine: **[EDSX Kit](https://github.com/piotrgodycki/edsx-kit)**.

## What it does

The idea is that everyone is full stack. Work is not split between a frontend developer, a backend developer and a tester: one person builds the whole change with an AI agent, even without knowing how to code, and a developer approves it.

Describe a block in the chat, or drop in a Figma link, a web page or a screenshot, and your AI agent builds it in your project. You review the draft on desktop, tablet and phone, and click any element to say what to change. When you accept it, the studio opens a pull request with a summary, test links, screenshots and what to test. Nothing reaches GitHub before that, and the site's own rules decide who can approve.

Managers, developers, QA, DevOps and authors each get their own Home and a chat that answers for their work. The work board shows pull requests and issues from To do to Done, next to your Jira issues. Releases merges what is ready, publishes the pages and checks the live site.

Authors change page texts and create pages from templates, with content in Document Authoring or AEM. Every block has a preview of its variants, its docs and its analytics, and Code opens the project's files in VS Code's editor. The studio also checks the site's performance and CDN, clears its cache, crawls it for broken links, page metadata and sitemap mistakes, and plans a migration from AEM 6.5 or Cloud Service.

You can follow a project from your phone, and share one setup with the whole team. Agents work only inside the project, and tokens stay in the system keychain.

<p>
  <img src="docs/assets/review.png" width="64%" alt="A draft under review next to the side menu: the device switch, Select, Comments, Undo, Accept, and the box for changes under the preview">
  <img src="docs/assets/phone.png" width="31%" alt="A project on a phone: one slim bar over its chat">
</p>

## Install

Download from the [site](https://piotrgodycki.github.io/edsx-studio/) or [Releases](https://github.com/piotrgodycki/edsx-studio/releases). The app is for macOS, signed and notarised. You need an agent signed in with your account and `git`; no Node. The site's [guide for teams](https://piotrgodycki.github.io/edsx-studio/guide.html) walks through the setup. [How to use the studio](https://piotrgodycki.github.io/edsx-studio/how-to.html) goes task by task, with where to click.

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

Want to help? Start with [CONTRIBUTING.md](CONTRIBUTING.md).

Docs: [architecture](docs/architecture.md), [releases](docs/releases.md), [the site](docs/site.md), [changelog](CHANGELOG.md).

## Trademarks

An independent project, not affiliated with, endorsed or sponsored by Adobe. Adobe is either a registered trademark or a trademark of Adobe in the United States and/or other countries.

## License

MIT © Piotr Godycki
