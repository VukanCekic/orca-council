# Council for Orca

Ask one question. Choose a provider and model for each of three independent reviewers and a **blind chair**. By default Claude, GPT (Codex CLI) and Gemini (agy) answer, and Claude judges. The chair sees the shuffled answers as A, B and C, with model names removed. Only after the verdict are the labels unsealed. You watch the whole thing live in an [Orca](https://github.com/stablyai/orca) tab.

![The Council tab: members answer, the blind chair judges, the verdict appears](docs/council.gif)

This is independent review followed by a blind judge, not a majority vote. The chair can favour the answer that disagreed with the other two.

| Ask in the panel | Watch the verdict |
|---|---|
| ![The Council panel: choose the providers and models for the reviewers and chair](docs/council-panel.png) | ![The Council tab after a council](docs/council-verdict-1280.png) |

## What you need

| | Required? | Why |
|---|---|---|
| [Orca](https://github.com/stablyai/orca) 1.4.248 or newer | yes | shows the Council tab |
| Node.js 20 or newer | yes | runs the council runner |
| `claude` ([Claude Code](https://code.claude.com)), signed in | if selected | default reviewer 1 and chair |
| `codex` ([Codex CLI](https://github.com/openai/codex)), signed in | if selected | default reviewer 2 and fact-checker |
| `agy` (Google Antigravity CLI), signed in | if selected | default reviewer 3 |

A council runs on **your own CLI subscriptions**: one call per member plus one for the chair. The chair’s CLI must be installed. A missing reviewer is skipped and the verdict says so. Two answers make a degraded council, one answer is not a council.

## Install and use

**1. Add the plugin to Orca.** Settings → Plugins → *Turn on plugins* → *Install plugin* → **Git URL**:

```
https://github.com/VukanCekic/orca-council
```

**2. Approve what it asks for.** Orca lists it before anything runs. Here is what each line is for:

| Orca says | Why Council needs it |
|---|---|
| Runs its own code in a separate Node.js process … with your user account's access | The worker reads each council's files to draw the tab |
| Read the name, branch, and terminal list of your focused workspace … | To pre-select the workspace you are in |
| Type and run commands in your terminals, local and SSH | To open one **Council** terminal running the council when you press Ask. Your question goes into a brief file, never into the command line. Council never types into your other terminals |
| Open your workspaces and their files in Orca, and run its built-in commands | To reopen a past council's tab when you click it in the list |

It makes no network requests of its own; the CLIs it starts talk to their own services. The code is short: [worker.mjs](worker.mjs), [lib/](lib/), [runner/](runner/).

**3. Ask.** Click the **Council** icon in Orca's right sidebar. Type a question, pick a mode, press **Ask the council**. A *Council* terminal opens in that workspace and the Council tab opens by itself and fills in live. Tick **Trial run** the first time: stand-in models, no AI usage, about 45 seconds.

### Choose the reviewers and chair

Under **Council roles**, pick Claude, Codex or Antigravity for each role, then choose a model. You can compare two models from the same provider, or assign the same model to multiple roles. Each reviewer has separate logs and an independent answer.

- **Custom ID…** accepts a model ID supported by the chosen CLI. This also works when Orca or `agy models` cannot list models.
- **Use last** restores the latest saved lineup in the selected workspace, including trials. **Reset** returns to the default lineup.
- **Facts** uses reviewer 2 as its fact-checker. Select **Use all three reviewers** to compare independent checks.

**Where councils go.** Each council is saved in the workspace's `.council/` folder, which ignores itself in git, so nothing gets committed. The panel lists them; click one to reopen its tab. `.council/live.view` in the file tree always shows the newest.

### Advanced: the terminal

The panel runs `runner/council.mjs`, and you can run it yourself from any Orca terminal (clone the repo first):

```bash
node ~/orca-council/runner/council.mjs doctor
node ~/orca-council/runner/council.mjs decision "Should we put Redis in front of the orders API?" --context docs/orders-api.md
node ~/orca-council/runner/council.mjs decision "Test question" --dry-run --pace 1
```

## Modes and options

| Mode | For | Members |
|---|---|---|
| `decision` | plans, architecture, tool choices | all three, blind chair |
| `deliverable` | a page, doc or plan before it ships | all three; the verdict reminds you it is not a test |
| `facts` | a research report before you act on it | Reviewer 2 checks the claims and the chair triages. Pass `--full` for all three |

```
node runner/council.mjs <decision|deliverable|facts> ("question" | --brief brief.md)
  --context <file>   inline a file for every member (repeatable; the prompt is capped near 25k characters)
  --project <dir>    folder the members may read (default: current folder)
  --members <list>   e.g. claude,codex
  --lineup <file>    JSON role assignments, mutually exclusive with --members
  --timeout <min>    per engine, default 15
  --root <dir>       councils folder (or COUNCIL_ROOT)
  --dry-run          stand-in engines, no AI usage (--pace 1 plays them at real speed)
  --no-open          do not open the tab in Orca
```

Models default to `opus`, `gpt-6.1-sol` and `gemini-4-argon-high`. Change them with `COUNCIL_CLAUDE_MODEL`, `COUNCIL_CODEX_MODEL` and `COUNCIL_AGY_MODEL`, using any model id your CLI accepts.

For example, save this as `roles.json` and run `node runner/council.mjs decision "Compare the proposals" --lineup roles.json --dry-run --no-open`. Replace the IDs with models available on your machine before a live run.

```json
{
  "reviewer1": { "provider": "claude", "model": "opus" },
  "reviewer2": { "provider": "codex", "model": "gpt-6.1-sol" },
  "reviewer3": { "provider": "claude", "model": "sonnet" },
  "chair": { "provider": "agy", "model": "gemini-4-argon-high" }
}
```

Exit codes: `0` verdict written (also when degraded), `2` no member answered, `3` the chair failed, `1` bad input.

## How it stays blind and read-only

```
brief ──► Claude ─┐                        ┌─► answers/A.md ─┐
      ──► GPT    ─┼─ shuffled, names ──────┼─► answers/B.md ─┼─► blind chair ─► verdict.md ─► unseal
      ──► Gemini ─┘  redacted for chair    └─► answers/C.md ─┘                    sealed.json → names
```

- **Members are read-only.** Claude runs with only Read/Grep/Glob, `--restricted` and no MCP servers. Codex runs with `-s read-only`, `--ignore-user-config` and `--ephemeral`. agy runs with `--mode plan --sandbox` in an empty throwaway folder; the runner warns if a file ever appears there.
- **The chair is blind.** It sees only the shuffled answers, with product and model names replaced by `[model]`. It runs in an empty temporary folder. Claude has an empty tool list. Codex uses a read-only sandbox with shell execution and web search disabled. Antigravity runs in sandboxed plan mode with slash commands disabled. The label-to-model mapping (`sealed.json`) never reaches it.
- **Custom Codex routing is opt-in.** Panel and `--lineup` runs use `--ignore-user-config` by default. For models that require your configured provider, set `COUNCIL_CODEX_USE_CONFIG=1` in the terminal environment. This loads your Codex configuration, disables hooks, plugins, apps and notifications for the invocation, and stops if it cannot verify that MCP servers are disabled. Only enable this with a trusted configuration.
- **Everything stays on disk** in the council's folder: brief, prompts, each CLI's raw output, the answers, the verdict and an `index.jsonl` log.

## Use it from Claude Code

Copy [skills/council](skills/council) into `~/.claude/skills/`. Then `/council decision <what>` writes the brief, runs the runner and presents the verdict, starting with what needs you.

## Develop

```bash
node --test                          # tab reader, worker, role assignments and runner with stand-in engines
orca plugin validate . --json
orca plugin dev load . --json        # loads as local.council; review the approval it returns
```

To see the tab without spending AI usage, load the plugin, run a paced dry run (`COUNCIL_FAKE_PACE=1 node runner/council.mjs decision "Test" --dry-run`) and watch it in Orca.

Tested on Windows 11 with Orca 1.4.248 and Node 24. The test suite and stand-in runs also work on macOS with Node 26. Issues and reports are welcome.

## Credits

Geist font by Vercel (SIL OFL 1.1, [editor/fonts/OFL-Geist.txt](editor/fonts/OFL-Geist.txt)). Company marks from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT, [editor/LICENSE-lobe-icons.txt](editor/LICENSE-lobe-icons.txt)). Claude, GPT, Codex, Gemini and Orca are trademarks of their owners. This plugin is not affiliated with Anthropic, OpenAI, Google or Stably.

MIT licence, see [LICENSE](LICENSE).
