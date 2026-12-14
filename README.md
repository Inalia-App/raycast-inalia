# Inalia for Raycast

Control [Inalia](https://inalia.app) from your Mac while presenting in Slidev, Keynote, a browser or an editor. Find a talk, share a QR code, take audience questions and review feedback without switching to the web dashboard.

## Get started

**Inalia Pro is required** for presenter commands because they use Inalia's MCP service. [Compare plans](https://inalia.app/pricing).

You'll need [Raycast](https://www.raycast.com/) on macOS and a verified [Inalia account](https://inalia.app) with access to talks. No API key is required.

1. Run **Log in to Inalia** in Raycast. Complete browser sign-in and return to Raycast. Allow write access if you want to change talks or post questions. **Search Talks** can still sign you in automatically. To switch presenter accounts, sign out first.
2. If you have no talks yet, run **Create Talk** and enter a title and date. Return to **Search Talks** and select a talk. Press **Return** to open its dashboard or **⌘ K** for all actions, including opening the deck or editing the talk.
3. Set a Raycast alias such as `in` for Search Talks, and global hotkeys for **Show QR Code** and **Audience Questions**. Enable **Talk Status** in Raycast settings for the menu bar.

## Present a talk

1. **Before you go live**, open **Search Talks**, select your talk and press **⌘ K**. If you see the **Demo** tag, choose **Disable Demo Mode**. Demo submissions aren't saved and you can't highlight questions in demo mode.
2. **Invite the audience.** Choose **Start Talk** and confirm. Use **Show QR Code** to display the audience code, or choose **Copy Audience Link** and paste the link into the event chat.
3. **Run a poll.** Use **Create Quick Poll** for a new question or **Browse Questions** for one you prepared. Show the question's QR code and open its results. Leave the talk running between polls: **End Talk** stops participation in every poll.
4. **Take questions.** Open **Audience Questions** to see what attendees asked. Highlight a question to show it to everyone, or mark it answered just on this Mac.
5. **Wrap up.** Switch **Show QR Code** to the feedback code or use **Copy Feedback Link** to share the link in chat. When you're ready to stop participation, confirm **End Talk**. Open **Feedback Inbox** to review messages and reactions.

### Which talk will a command use?

- **Search Talks**, **Start Talk** and **Feedback Inbox** let you choose when launched directly from Raycast.
- Shortcuts like **Show QR Code** use the only running talk. If none are running, they use the only unstarted talk scheduled for today. If the choice is ambiguous, Raycast shows a picker.
- **Talk Status** applies the same rule to today's unfinished talks first. It only looks at other dates if there are no unfinished talks today. Actions launched from the menu use the talk shown there.

For example, if yesterday's talk is still running and today's only talk hasn't started, **Show QR Code** from Raycast opens yesterday's code. To share today's code, choose **Show QR Code** from the menu bar or from today's talk in **Search Talks**.

## Commands

| Command | What it does |
| --- | --- |
| Search Talks | Search by title, event, location or number across live, upcoming and previous talks. |
| Current Talk | Check talk state and control feedback, audience questions and live reactions. |
| Talk Status | Show question, feedback message and feedback reaction counts. Refreshes about once a minute; optional new-question HUD in preferences. |
| Open Dashboard | Open the private presenter dashboard. |
| Copy Audience Link / Copy Feedback Link | Copy the corresponding public short link. |
| Show QR Code | Switch between audience and feedback codes, copy the link or PNG, or save to Downloads. QR generation is local. |
| Start Talk / End Talk / Toggle Demo Mode | Confirm a change to the selected talk. Plan and account restrictions still apply. |
| Audience Questions | Sort by highlight and votes, enlarge questions, copy, highlight for everyone, or mark answered/hidden on this Mac. Refreshes every 15 seconds during a live talk. |
| Browse Questions | Share a poll QR code, copy a Slidev component, view results and text word frequencies, or open the full results page. |
| Create Quick Poll | Add a yes/no, single choice, multiple choice or open text question and show its QR code. Start the talk to accept responses. |
| Generate Poll from Selection | Use the draft action to send up to 5,000 selected characters to Raycast AI after confirmation. Review and edit before creating the question. |
| Feedback Inbox | Read messages, copy testimonials, inspect reaction totals, summarize or compare with up to two other finished talks. |
| Create Talk | Enter a title and date or use **Choose Calendar Event** to prefill from the next 30 days in Apple Calendar. Review the fields before confirming. |
| Log in to Inalia | Connect your presenter account or verify an existing session without fetching the full talk list. Also available from Talk Status when signed out. |
| Sign out of Inalia | Remove the presenter OAuth session from this Mac. Revoke the connection from your Inalia account to invalidate it on the server. |

### Raycast AI

Use **Ask Inalia** or mention `@inalia` in Raycast AI. Raycast connects directly to Inalia’s hosted MCP server and handles its own OAuth consent, separately from Search Talks. No manual MCP installation is needed. For example:

- “Compare feedback from my last two finished talks and suggest three improvements.”
- “Which audience questions have the most votes in my live talk?”
- “Add a yes/no poll to my talk on Friday asking whether people use TypeScript.”

AI is optional. Review Raycast’s tool permissions before granting access: the server offers write and delete operations as well as reads. AI cannot see local answered or hidden flags. Signing out of the extension commands does not disconnect Raycast AI. The Feedback Inbox summary action shares up to 20,000 characters of messages per talk, talk titles and reaction counts. Only use AI on content you have permission to share.

### Limits and privacy

- The extension uses Inalia's hosted MCP service over HTTPS, including for non-AI commands. Ordinary commands do not call an AI model. Browser OAuth uses PKCE with a temporary loopback callback. Raycast stores credentials in its OAuth token store. No API key or separate MCP configuration is required.
- The menu bar shows **feedback reactions**, not live emoji activity. Inalia's MCP tools do not expose unique attendance, elapsed presentation time, live reaction totals or star ratings. Counts are snapshots, not a live stream.
- Highlighting is shared. Answered and hidden flags only organize the local inbox. The extension stores these flags and last-seen counts in Raycast local storage. The most recently copied QR image is kept in extension support storage. Calendar access is requested only when importing an event.
- Polls are Inalia questions, not separate live sessions. There is no independent close-poll operation. Ending a talk ends participation for **all** its questions. Do not retry a timed-out creation until you check whether it succeeded.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| The menu bar shows a dash instead of a count. | Check the talk title and state. Counts appear only while the talk is running. Choose **Refresh** to check again without waiting for the next update. |
| People can't submit questions. | Open **Current Talk** and check that the talk is running and audience questions are enabled. For a poll, share the question's own QR code from **Browse Questions**. |
| Creating a talk or poll timed out. | Check **Search Talks** for the title or **Browse Questions** for the prompt before trying again. The server may have saved it even if Raycast didn't receive a response. |
| Raycast shows the wrong account's talks. | Run **Sign out of Inalia**, switch accounts in your browser and open **Search Talks** to sign in again. |

## Development

To install from source, use Node.js 24 and npm:

```sh
git clone https://github.com/Inalia-App/raycast-inalia.git
cd raycast-inalia
npm ci
npm run dev
```

To validate the extension and build it for distribution:

```sh
npm test
npm run check
npm run lint
npx ray lint
npm run build
```

Tests exercise selection, payloads, result aggregation, short codes, mocked MCP pagination and OAuth with a real local callback and mocked provider. They use no Inalia account. Before a release, verify browser consent, refresh, calendar permission, AI confirmations, QR scanning and presentation changes in Raycast using a disposable talk.

[MIT](LICENSE)
