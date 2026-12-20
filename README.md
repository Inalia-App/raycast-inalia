# Inalia for Raycast

Manage talks, share QR codes, run polls and review audience feedback on your Mac. Requires a verified [Inalia Pro](https://inalia.app/pricing) account. Raycast AI is optional.

## Get Started

1. Run **Log in to Inalia** and authorize your account in the browser. Allow write access to change talks and polls, and audience access to read incoming questions and feedback.
2. Open **Search Talks** or schedule a presentation with **Create Talk**. Raycast requests Calendar access only if you choose to import an event.
3. Select a talk and press **⌘ K** to edit it, manage polls or start presenting. Enable audience questions and feedback separately if you want to collect them.

## During a Talk

- Use **Show QR Code** to invite your audience. Switch to **Show Feedback Code** before ending the talk.
- Choose **Create Quick Poll** to ask a question or **Browse Questions** to share a prepared poll and see its results.
- Open **Audience Questions** to highlight a question on your slides. Marking a question answered or hidden affects only this Mac.
- Add **Talk Companion** or **Upcoming Talks** to Root Search, or enable **Talk Status** in the menu bar. Turn on question notifications in extension preferences to see new question counts.

## AI and Account Access

**Generate Poll from Selection** and the summaries in **Feedback Inbox** ask for confirmation before sharing text with Raycast AI. **Ask Inalia** (`@inalia`) connects separately to Inalia’s hosted MCP server on first use.

**Log out of Inalia** disconnects commands and widgets on this Mac after confirmation. It leaves Raycast AI and local question statuses unchanged. To switch accounts, log out and then run **Log in to Inalia**. To revoke either connection, open **Security → Connected Apps** in your Inalia profile.

[Read the Raycast guide →](https://inalia.app/docs/presenting/raycast)

## Development

With Raycast and Node.js 24 installed:

```sh
git clone https://github.com/Inalia-App/raycast-inalia.git
cd raycast-inalia
npm ci
npm run dev
```

Run `npm run prepare-store` to check the source, run the tests and validate a clean Store package. This command does not push or publish anything.

The [initial Store submission](https://github.com/raycast/extensions/pull/35107) is already open. Wait until it merges before using Raycast’s [official publishing workflow](https://developers.raycast.com/basics/publish-an-extension) for updates. The CLI uses a different branch and would open a duplicate PR.
