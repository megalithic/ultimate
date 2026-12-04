Everything that waits on the user, newest first, answered in place: the `inbox` surface, first tab after Agent. Its
items are the open questions in the live Messages log merged with the items other extensions provide (`items.ts`);
a question leaves the moment it is answered or dismissed, wherever
that happened, a provided item when its provider stops listing it. Browser only: no `server.ts`, no documents, no
actions of its own.

## Provided items (`ui.solid.tsx`)

Another extension puts its own things to do in the Inbox (a command to run in a terminal, say) by providing the
`InboxItems` point from its `web.solid.tsx`: `provide(InboxItems, () => items)`, where `items` is an accessor of
`{ key, at, conversation?, tag, title, gist?, text?, pane }[]`. `key` is unique across providers (`shell:12`), `at` when it
started waiting, `tag` the row's kind tag, `title` one line of inline Markdown (rendered without images in the
reading pane, text only in the list), `pane` the reading pane's content below the title, its buttons included;
with `conversation` the row names it and the pane offers **Open in branch**. Every provider's items count in the
sidebar row and the To-dos' "For you" row too: they all read `Waiting` from `ui.solid.tsx`. A provider that throws is left
out behind its inline error card. Items are entries keyed by string; a question's key is `message:<id>`.

With Side chat enabled, `ItemFollowUp` adds **Ask #id about this…** below provided items with a `conversation`.
It forks that conversation's last finished turn read-only, includes the title and optional `text`, and opens in the
Inbox reading pane through `QuestionPane` (whose input includes the provided `item` as well as a question `message`).
One fork stays open per item; reopening returns it. The closing summary returns to the item's conversation, or
@ultimate if it was concluded. Ending with X or **Send answer** while the side chat has unsent composer text offers
**Keep editing**, **Include draft** (quoted word for word in the summary), or **Leave it out**. Quiet endings and
handoffs do not ask about drafts.

## Surface (`web.solid.tsx`)

- **List**: one list, newest first, each row with a type badge (an outlined pill with a coloured dot, so it never
  reads as the filled feature chip beside it): **question** sky, **test** violet (a question that links a local or
  tailnet preview, or whose lead says it is ready to test or try, and a provided `preview` item), **action** orange,
  **artifact** emerald, **link** teal, **dream** indigo, and any other provided tag by its own name in grey. Amber
  stays for stale and waiting. The row also shows the asking branch's feature chip and `#id` as the sidebar draws
  them, the message's bold lead or first line as its title, as plain text (a link's text, never its URL), its first
  question as the gist, and how long it has waited, amber once stale. Computed in the page (`arrange` and `layout` in
  `items.web.ts`), no model call.
- **Filters** above the list: `All · N`, then one badge per type present with its count, in the same colours.
  Single-select; pressing the active one again returns to All. An empty filter (its last item left) says so and
  offers **Show all**. A card link (`?inbox=`, `inbox:open`) resets the filter to All so its item shows. On a phone
  the filters are one row that scrolls sideways.
- **Pinned**: the pin on a row (shown on hover or focus, always while pinned) or **Pin** in the reading pane keeps
  an item above everything else until it leaves the Inbox, for things that must not be forgotten (a post-deploy
  step, a portal change). A pin remembers the item's key and `at`, so an item that leaves and comes back with the
  same key is no longer pinned.
- **Stale**: the header's `N stale · on top` toggle, on by default, keeps items waiting over a day under the pinned
  ones; off, they return to the list in their place. Without stale items the header shows the oldest wait instead.
- Pinned and stale blocks show three items each, with **N more** / **less**; a selected item beyond the first three takes the third slot, so a folded block never shows more than three.
  Each item appears once: pinned beats stale, stale beats the list. The filter applies to every block.
- **Reading pane** for the selected item: the title with inline Markdown and working links, without title images,
  the rest of the text (messages' `Body`), its forwarded images
  (`MessageImages`), a button for every link on the card (`linksOf`: the text, its questions and their options'
  details; code blocks skipped, each target once, at most ten): a preview (`Preview :4799 #12`) or Tidewave on
  `localhost`, `127.x` or a `.ts.net` host, a GitHub PR or issue (`PR repo#42`), any other web page by its host, all in
  a new tab; a `~/…` or absolute home or temp path by its file name, opened in Reader (granted first) when it is
  Markdown and Reader is on, else copied; `message N` opens that card and `#N` that conversation, never the card
  itself or its sender. Then **Open in branch #id** (messages'
  `messages:open {conversation, message}`), and the answer card itself (questions' `MessageQuestions`). An extension
  providing `QuestionPane` (`ui.solid.tsx`) may take a question's pane over: side-chat shows the question's side chat there
  while it is in front. When the shown item leaves, the one that took its place, the next row in the list, shows.
- **Keys** (desktop): `j`/`k` move the selection through the rows on screen (the filter and folded blocks
  applied), `⇧O` opens the branch (plain `o` is the card's "Something else…"),
  and the card's own keys (1–9, letters, ↵, ⇧↵) answer the shown item: the Inbox passes `keys` to the card. A
  branch's transcript keeps its own rule (`keyCard`) when the Inbox is not on screen.
- **Phone**: the list full width; a tap shows the item full screen with a back arrow, the answer card after the text.
- **Zero**: "Nothing waits on you", the questions answered or dismissed today, and **Back to @ultimate**.

The durable UI key `ext.inbox.selected` holds `{ key, at, rank, open }`, `rank` being its block (pinned, stale,
list). The list and the reading pane show that key if present. If it leaves, they show the next row after it in the
list's order (by block, then newest first), or the last row if none follows, and the selection moves to that row, so
a newer arrival never takes its place. With no selection they show the first row. Desktop ignores `open`; the phone's
back arrow clears `open` without forgetting the selection.

The view keeps four more durable keys: `ext.inbox.pinned` (`{ key, at }[]`, shared by every viewer and device; a
pin toggle changes only its own pin, and pins of items no longer waiting stay stored but show nothing), and per viewer `ext.inbox.filter`, `ext.inbox.stale-on-top`
and `ext.inbox.expanded` (the blocks showing all their items). The sidebar row, the To-dos row, the rail badge and
the app badge count everything, whatever the filter.

`?inbox=<key>` on load opens the surface at that entry and removes the parameter from the address. The
`inbox:open {key}` event does the same at runtime (a push notification's tap, `extensions/push`). A plain number, in
either or as `inbox:open {message}`, is a question's message id. A link to an entry that has not loaded yet keeps
its key with `at: 0`, so the entry shows when it arrives and the selection takes its real age.

## Elsewhere

- **Card links**: "card 125", "card #125" or "message 125" in any transcript, an agent's or the user's, links to that message
  when it went to the user (`card-link.solid.tsx`, a `link` renderer). A card still waiting opens here; an answered or
  dismissed one opens in the branch that asked it, at the card with its answer. The words stay as written, with an amber
  dot while it waits or a check once settled, and the tooltip names the branch, the state and the card's title.
  Message numbers restart in each chapter, so a number quoted from an earlier chapter links to this chapter's card.
- **Sidebar**: a row under @ultimate's (`sidebar.under-ultimate`), amber `Inbox · N · oldest 2h` while items wait,
  a quiet `Inbox` at zero; a click opens the surface. @ultimate's own row then says only `waits on you`.
- **To-dos**: the panel's "For you" keeps one `Inbox · N` row, provided items counted, that opens it.
- ⌘K **Open Inbox**.
- **App icon**: an installed app shows the same count as a badge on its Dock, taskbar or home-screen icon
  (`navigator.setAppBadge`), cleared at zero and left alone until the open questions have loaded; a browser without
  the Badging API shows nothing, and iOS shows it only once notifications are allowed. It follows the open pages, so
  the last count stays on the icon after the last window closes.
