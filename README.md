# agent-skills

Three skills for coding agents. They ship as a Claude Code plugin, and they also work as plain `SKILL.md` folders in any agent that reads skills.

| Skill | Use it when |
|---|---|
| [`plan-approve-prove`](skills/plan-approve-prove/SKILL.md) | You want the plan before any edit (files, change, why, UX/DX/AX), approval before work, before/after proof after it, and every error found turned into a test, lint rule or check. |
| [`before-after-proof`](skills/before-after-proof/SKILL.md) | You need a before/after video, terminal recording or GIF of a change, for a review page or a pull request. |
| [`adversarial-review`](skills/adversarial-review/SKILL.md) | Before a merge: a different reviewer (the project's own rule, else Codex if installed, else a subagent on another model) tries to break the change, and the result is recorded in the PR. |

## Install

Claude Code:

```
/plugin marketplace add joaq-uinv/agent-skills
/plugin install agent-skills@joaq-uinv-skills
```

Then ask for a change in one line. Plugin skills carry the plugin's name:

```
/agent-skills:plan-approve-prove The signup form accepts "ana@" as an email. Fix it.
```

Without the plugin, copy `skills/<name>/` into a skills directory: `.claude/skills/` in one project, or `~/.claude/skills/` (or `~/.agents/skills/`) for all of them. The command is then `/plan-approve-prove`. If one project holds a copy and the plugin is also installed, turn the plugin off there (`"enabledPlugins": {"agent-skills@joaq-uinv-skills": false}` in `.claude/settings.local.json`) so the agent does not see two copies.

## Scripts

These are Node scripts with no dependencies and no shell-specific syntax. They need Node 20 or later and run on macOS, Linux, Windows and WSL.

| Script | Does |
|---|---|
| `check-proof-env.mjs` | Preflight: Node version vs `.nvmrc`/`engines`, a Windows npm under WSL, a partial `node_modules`, Docker, ffmpeg, `gh` |
| `record-terminal.mjs` | Runs commands and writes a transcript (`.log`) plus an asciicast (`.cast`); no shell redirection, works on Windows |
| `compose-before-after.mjs` | Two clips to a side-by-side MP4 plus a GIF; uses native ffmpeg, or Docker if there is none |
| `publish-pr-media.mjs` | Pushes media to a `pr-media` branch and prints the markdown for a PR body (GitHub's API cannot upload attachments) |
| `pick-reviewer.mjs` | Chooses the reviewer: the project's own review rule, else Codex if it runs, else a subagent on a model other than the author's |
| `codex-review.mjs` | One read-only `codex exec` review against a base ref; exit 0 approve, 1 needs-attention, 2 tool failure (including an approve from a run that read nothing) |

## Develop

```
npm test
```

CI runs the tests on Ubuntu, macOS and Windows with Node 20 and 24. The end-to-end video test is skipped where neither ffmpeg nor Docker is available.

## License

MIT
