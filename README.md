# agent-skills

Two skills for coding agents. They ship as a Claude Code plugin, and they also work as plain `SKILL.md` folders in any agent that reads skills.

| Skill | Use it when |
|---|---|
| [`plan-approve-prove`](skills/plan-approve-prove/SKILL.md) | You want the plan before any edit (files, change, why, UX/DX/AX), approval before work, before/after proof after it, and every error found turned into a test, lint rule or check. |
| [`before-after-proof`](skills/before-after-proof/SKILL.md) | You need a before/after video, terminal recording or GIF of a change, for a review page or a pull request. |

## Install

Claude Code:

```
/plugin marketplace add joaq-uinv/agent-skills
/plugin install plan-approve-prove@joaq-uinv-skills
```

Then ask for a change in one line:

```
/plan-approve-prove The signup form accepts "ana@" as an email. Fix it.
```

Other agents: copy `skills/<name>/` into the agent's skills directory (`~/.claude/skills/`, `~/.agents/skills/`, ...).

## Scripts

These are Node scripts with no dependencies and no shell-specific syntax. They need Node 20 or later and run on macOS, Linux, Windows and WSL.

| Script | Does |
|---|---|
| `check-proof-env.mjs` | Preflight: Node version vs `.nvmrc`/`engines`, a Windows npm under WSL, a partial `node_modules`, Docker, ffmpeg, `gh` |
| `record-terminal.mjs` | Runs commands and writes a transcript (`.log`) plus an asciicast (`.cast`); no shell redirection, works on Windows |
| `compose-before-after.mjs` | Two clips to a side-by-side MP4 plus a GIF; uses native ffmpeg, or Docker if there is none |
| `publish-pr-media.mjs` | Pushes media to a `pr-media` branch and prints the markdown for a PR body (GitHub's API cannot upload attachments) |

## Develop

```
npm test
```

CI runs the tests on Ubuntu, macOS and Windows with Node 20 and 24. The end-to-end video test is skipped where neither ffmpeg nor Docker is available.

## License

MIT
