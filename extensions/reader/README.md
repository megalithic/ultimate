Read a markdown file beside the conversation you came from, and send the agent one review of the passages you marked.

# Reader

Off by default (`defaultOff` in `shared/extension-api.ts`); turn it on with `"extensions": { "enable": ["reader"] }` in
`~/.ultimate/settings.json` or the project's `.ultimate/settings.json`. It needs Review, whose `send` action delivers
the comments and whose types they share.

## Export

The header's **Export** menu offers **HTML**, **PDF**, and **Markdown bundle**. HTML downloads the rendered column with loaded images embedded, inline SVG, same-origin stylesheet rules, a restrictive CSP and no scripts or comment controls. PDF opens the browser print dialog with only the reading column. Both include provenance and an exported-from footer with local time. Markdown bundle downloads the original markdown and guarded relative images in a STORE zip (50 MB total); inaccessible, oversized or folder-escaping images are skipped and reported in a toast. No hosted links are created.

## Opening a file

- **From chat**: an inline code span holding a markdown path (`docs/plan.md`, with `:12`, `:12-14` or `#L12`) and a
  link whose href is an absolute path to a `.md` file open it at that line. Web links stay as they are. Chat's link
  hardening blocks a plain relative href before any renderer sees it, so from chat only code spans and absolute-path
  links open.
- **Inside a read file**: relative links are rewritten to the file's real absolute folder before rendering
  (`blocks.shared.ts` `localLinks`, on the parsed Markdown, so code spans and fences stay as written). A link to a markdown
  file opens it in the same root, never a copy at the same relative path in another checkout; a local link to
  anything else shows as text.
- **From a card**: the `file:line` chips of a review sent from the reader show the relative path and reopen the
  absolute file named in the review's spec at that line (`blocks.shared.ts` `chipTarget`).
- **⌘K "Read markdown file…"**: markdown files in the checkout or non-git folder, newest first, or a typed path.
- **Address**: `/?read=<path>[&line=N]`, and the address carries `?read=` while Read is on screen.
  `events.emit('reader:open', { path, line? })` does the same from code (`openReader` in `link.solid.tsx`). The file
  shown belongs to the tab: opening a file in another tab never moves this one. The last file opened is shared only
  as the starting point for a tab that has none yet.

With no file open, the surface lists **Documents**: what other extensions offer through the `reader.documents` point
(`points.ts`: `{ key, path, title, description?, conversation?, call?, at }`) plus every file with a thread, newest
first by the date each row shows: when the file was last edited, or when it was offered while Reader cannot read it
yet. Each row shows its title, description, path and that date; front-matter `title` and `description`, or
the first heading and sentence, come from the user-only `summaries { paths }` action, which reads only the first
4 KB of each path Reader may already read. Clicking a row opens it, granting it first when it is not yet readable.
The `#id` button shows the conversation it came from and, when `call` names the tool call that offered it, reveals that
entry (`messages:open`); a threaded file also links its thread. The header's **Documents** button returns to the list.
The dotfiles `inbox-items` extension offers its open `.md` artifacts; done items leave the list.

The **Read** surface shows the file in a reading column, split into the blocks chat's Markdown splits it into and each
rendered by chat's `Markdown`, with a conversation docked on the right (on a phone, the header's `#id` button switches
to it): the file's thread once it has one, else the shown conversation. YAML front matter shows as a small muted
block. The file is read again whenever the docked conversation's transcript changes and when the window regains
focus, so the agent's edits show while you read. Every block, prose, comment cards, code, diagrams, tables and images
alike, fills one centred, padded column up to 72rem.

A quiet folder sidebar lists sibling markdown files, most recently edited first, and expandable subfolders by name;
the current file is marked. Each file row shows its title (front-matter `title`, else its first `#` heading, else the
filename) with the filename and when it was edited small and muted below, and its front-matter `description`, else
its first sentence, on hover (`blocks.ts` `summaryOf`). Only the first 4 KB of each file are read for this, through a handle that does not follow symlinks; rows never wrap.
On phones, **Folder** opens the same navigation in a sheet. With four or more `##` sections, **On this page**
links to each section and marks the section in view. Flat front matter `source`, `written`, `commit` and `by`
appear as one muted provenance line under the title; the raw front matter remains available, collapsed.

With text selected in the reading pane, press `c` or, on macOS, ⌃A to comment on it. These shortcuts do nothing
while typing or while a comment is being written; ⌘A keeps its normal select-all behaviour.

## Files outside the project

A user-only `grant { path }` action explicitly allows one real absolute markdown file (also accepting `~/`).
Inbox's Open in Reader integration can grant first, then emit `reader:open`; opening a path or a failed read never
grants it automatically. Reader knows no Inbox ids. Grants live in `reader.grants` on the root conversation,
expire after 30 days and keep at most the newest 200. They never widen project roots or resolve relative paths.
Direct markdown and image siblings are allowed except in the home folder, `/`, or under a temporary root.
No parent or subfolder is included. Folder navigation lists only readable markdown siblings, with no subfolders;
`folder { dir }` stays project-only. Reads and threads use the same resolver and guarded file reads.

## A thread per file

Opening a file starts nothing. The first Send on a file starts its **thread**: a lineage branch of the conversation
the file was opened from (the shown one), whose first input is that Send's review, so it carries only the comments on
that file. From then on the reader docks the thread whenever it shows that file, whichever conversation is shown, and
the main Send on the file goes to it. Threads are kept by the file's absolute path in the `reader.threads` document on
the root conversation (`threads.ts`, `server.ts` `thread`). A thread whose conversation is gone is replaced by a new
branch on the next Send. With a thread, the file is read from the conversation the thread branched from.

A file whose thread is live can be re-pointed: the Send menu's last item, **Send review to a new thread for this
file…**, asks first (the new thread does not see the comments sent to the old one), then sends this review with
`thread { fresh: true }`. That branches the conversation the old thread came from again, as on a first Send, and
overwrites the file's entry, so later Sends and the docked thread follow the new one. The old conversation is left as
it is. It sends the pending comments like any Send; a comment still being written stays in its composer.

The branch is made through lineage's `branch` service with `deliver: false`: a fork of that conversation at its latest
entry, inheriting its history (from a root, its memory brief instead), model and thinking level, in the project root
without a worktree, and its prompt names the file. The footer's button reads `Send to new thread` until then,
`Send to #<id>` after.

## Comments

Paste or drop PNG, JPEG, WebP or GIF screenshots into a comment: up to four per comment and eight per review.
Text is still required. Images are resized and uploaded immediately; small previews stay with the browser's draft,
with a remove button, upload progress and errors. Draft and sent cards show thumbnails; the recipient sees real image
blocks, numbered across the review so each screenshot stays tied to its comment. Uploads expire after 30 days;
a missing image is noted when sending.

Select text in one or more blocks and press **Comment** (in the margin beside the selection, or a pill at the bottom on
narrow screens). The comment covers the source lines the selection spans (`blocks.shared.ts` `selectedLines`); its excerpt is
the selected text, capped like Review's (40 lines, 8 KB). **Add comment** (⌘↵) pins a draft under the block, editable
and deletable; **Cancel** or Escape closes the composer. While a comment is being written, Comment and the other
comments' Edit are off, saying to save or cancel it first.

Drafts live in this browser's local storage, one key per comment and one for the note:
`ultimate.reader.drafts:<absolute path>:<comment id>` and `…:<absolute path>:note`, one set per file whichever
conversation shows it, since the file has one thread. No write reads and rewrites a shared value, so two tabs only
write the same key when they edit the same comment; other tabs refresh on the `storage` event. The comment being
written is saved on every change under `…:<absolute path>:writing:<tab>` (one slot per tab, its id kept in session
storage), so it comes back after a surface switch or a reload and two tabs never type over each other's. Each tab
holds a Web Lock named after its id for its life; a duplicated tab, which inherits the id with session storage, finds
it held and takes a new one. A write the browser refuses (storage full) keeps the text in its composer or note box,
marked not saved, and held in this tab's memory until a later write of the same key succeeds. A Delete or Discard the
browser refuses says so where it was pressed.

The file is known by its real absolute path once read: re-reads, reopening and draft keys use it, so the same relative
path in the conversation's worktree never swaps in another file. The relative path is shown, and is the `file` the
comments name. When the file changes, a draft follows its text (`place`): same lines, else the nearest place its source
reappears, else the line holding its excerpt's first words; if the text is gone it stays at its old line marked **text
changed**.

The footer reads `N comments · + note · Discard · Send to #<id>` and shows while comments or a note remain. The main Send asks
`thread` for the file's thread, then calls Review's user-only `send` on it with `spec: "read:<absolute path>"` and every
comment as `{ file: <relative path>, side: "new", start, end, excerpt, text }`, sorted by line, plus the optional note.
Send stays disabled, with the reason, while there is no comment, the note or a comment is over Review's 4,000
characters, or there are more than 50 comments (`sendProblem`). When it lands, only drafts still exactly as sent are
cleared, under the key of the file Send started from even if another file is shown by then (`sendDrafts`); if the
browser refuses to clear them, the bar reads `Sent to #<id>, but its drafts could not be cleared`. The thread gets it as one `review.comments` input, which this extension renders as a card
(`card.solid.tsx`) for `read:` specs only; every other review keeps Review's card.

## Send to…

The main Send button keeps using the file's thread. Its adjoining menu sends the same review directly to the
shown conversation, @ultimate, or one of five recent conversations, without creating or changing the file's thread;
or, once the file has a thread, to a new thread for it (above).
Draft clearing is unchanged; the result bar identifies the conversation that received it.

## Decisions

A single-line list item like `1. **Storage:** (a) Local *(recommended)*; (b) Remote.` becomes an answer card.
Recommendations are labelled, never selected automatically. Picking adds one pending comment on that line;
picking again replaces it, and Clear removes it. Untouched decisions send nothing. Mixed lists keep their other
items as Markdown runs between cards. Each pick is a draft with its own `decision-<uuid>` id (colons are reserved for writing slots). A decision owns the picks made on exactly its text that still sit at its line, so picking replaces them and Clear removes them. A pick whose decision was reworded or deleted stays an ordinary pending comment. The new pick is saved before the old ones are dropped, so a refused save keeps the old pick.

## Server (`server.ts`)

User-only actions (`refs.ts`), so codemode cannot call them:

- `read { path, conversation? }` → `{ path, absolute, root, text, mtime }`. `.md`/`.markdown` regular files up to 2 MB.
  A relative path resolves in the conversation's worktree, then the project root; an absolute one must be inside those
  roots or allowed by an explicit grant as above. The worktree counts only while the workspaces index has it ready
  and its Git common dir is the project's (`paths.ts` `checkoutRoots`); an agent's cwd never does, since it can be any folder. Roots and target are compared
  after `realpath`, so `..`, `~` and symlinks pointing out are refused. The file is then read through one handle
  opened without following a final symlink, whose real path must still be inside the root and the same file (device
  and inode), at most 2 MB plus one byte, so a swap or growth after the check is refused (`paths.ts` `readResolved`).
- `image { path, conversation? }` → `{ data, mimeType }` (base64). PNG, JPEG, WebP and GIF regular files up to
  8 MB, with the same roots, realpath checks and single-handle bounded read as `read`. SVG is not allowed.
  Relative image destinations in read files are resolved beside the markdown file and rendered as data URLs;
  absolute local paths use the same action. Chat images and remote image URLs are unchanged. A failed image shows
  a quiet error line.
- `summaries { paths, conversation? }` → `{ files }`: at most 200 paths, each resolved as `read` does; a readable one
  gives its real absolute path, mtime and the title and description of its first 4 KB, any other only
  `readable: false`.
- `files { conversation? }` → `{ files: [{ path, mtime }], truncated }`: `git ls-files -co --exclude-standard`
  markdown in the checkout, newest first, at most 2,000.
- `thread { path, conversation }` → `{ id, from, path, started }`: the file's thread, the file resolved as `read` does
  from `conversation`. Two calls at once for one file start one branch. `fresh: true` starts a new branch even when the
  file's thread is live and records it as the file's thread; it waits for a plain call already running for the file.

## Privacy

The reader reads local markdown and image files and uploads comment screenshots to the host's attachments folder.
Images in a read file are sent to the browser, not stored in a document or sent to a model; images outside the
allowed roots or file grants cannot be read. Its thread state is the `reader.threads` document: each file's absolute
path, relative path and thread, never its text or comments. Drafts stay in this browser's local storage
until sent or discarded. Sent comments live in the chosen recipient conversation (the file's thread by default).
