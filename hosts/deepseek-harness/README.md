# busy-clawd for DeepSeek Harness

A small pixel Clawd who stands on the top edge of the message box in the DeepSeek Harness web app and acts out what the agent is doing. He is a port of the Claude desktop version: the drawings, scenes and motion are the same engine in [`hooks/`](../../hooks), bundled into one client plugin.

## Install

You need DeepSeek Harness with the `dsh` command on your `PATH` (developed against 0.3.0-rc.5). From the repository root:

```
dsh plugin --profile web add ./hosts/deepseek-harness
dsh web
```

From a packed tarball, extract it and install the directory it makes:

```
tar -xzf busy-clawd-dsh.tgz
dsh plugin --profile web add ./deepseek-harness
dsh web
```

**To remove him:** `dsh plugin --profile web remove busy-clawd-dsh`

Installing from a GitHub subdirectory is not reliable, because the package needs its `lib/` folder; a checkout installed from disk is the sure way.

## What he acts out

| What the Harness is doing | What he does |
|---|---|
| running `bash` or `pwsh` | hops on a terminal |
| `read`, `grep`, `glob`, `lsp`, `skill` | reads a page |
| `edit`, `write`, `apply_patch`, `str_replace_editor` | swaps a line of code |
| `web_search`, `web_fetch` | loads web pages |
| a running `subagent` or `subagent_fork` | a mini works beside him, up to five; his own work comes first |
| thinking before any work in the response | ponders on his feet |
| thinking after some work | thinks at his desk, over the last thing he did |
| streaming a text reply, or `send_message` | types a reply |
| a model retry that is still in flight | keeps trying to get through |
| a manual compaction that has not landed yet | squashes lines on a laptop |
| a turn that ended with an error | sits at his desk, lost |
| an interrupted response | pauses where he is |
| a response that ended well | hops twice, then stands about |

A response gets one of five computers, kept until it is over. A narrow window shows fewer minis, and reduced motion keeps him still. Clicking him makes him smile and wave; the minis wave too.

## What he looks at

Only the kind of a chat node or block, the status of an assistant step, whether a retry is in flight, whether a compaction has landed, and the name of a tool. He never reads message text, reasoning text or tool arguments. He opens no files, uses no network and has no runtime dependencies beyond the page's own React.

## Not included

- **The wardrobe:** right-clicking him does nothing here; the wardrobe is part of the Claude desktop version.
- **Messages between sessions:** the paper planes, calls and letters are not played.
- **The nine arrivals:** he simply turns up when the conversation is opened.

## Development

```
npm install --no-save esbuild
npm run build     # writes lib/client.js and lib/index.js
npm test          # 8 tests of the activity mapping
```

`lib/` is committed on purpose: installing from git does not run a build, and pnpm does not run `prepare` for git dependencies by default, so the built client has to be in the tree. `src/client/activity.ts` maps the Harness snapshots to the `Doing` the engine understands; `src/client/Clawd.tsx` draws the frames and handles clicks; `src/client/index.tsx` registers into the `conversation.input.overlay` slot.

## Other clients

Cursor, Grok Bot and WorkBuddy AI (international) are **not** supported. Their public plugin APIs have no way to draw beside or over the message box, so there is no injection point to use, and this repository does not patch closed clients.
