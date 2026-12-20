# Project rules

## Save tokens
- `vault/` is the project's notebook. Start at `vault/Home.md` and open only the notes the task needs.
- Use notes to find files, then read those files before editing. If a note disagrees with the code, trust the code and fix the note.
- Do not scan the whole codebase unless the notes have no answer. Say so first.
- Run one agent at a time. Give it only the current step, the decisions that matter and the file paths it needs.
- Keep replies short. Do not paste back code I can see in the files.

## Who does what
- **Me:** design direction, approvals, final say.
- **Main session:** builds UI with me. Never hand UI edits to an agent.
- **Run by commands:** `senior-dev` (plan, final review), `coder` (logic), `scribe` (vault).
- **Run only when I ask:** `design-checker`, `qa`, `metrics`, `tutor`. You may suggest one in a single line.

## Flow
`/feature` plans. `/design` builds a UI step, `/next` builds a logic step. `/wrap` records it. No building without an approved plan, except small one-file changes.

## No slop
- Make the smallest change that fully solves the step. No extras, no new dependency without asking.
- Never invent content: no filler copy, fake stats or fake testimonials. Ask me for the real thing.
- `vault/Reference/Design.md` wins over any skill.

## Help me understand
- Explain a new concept in one or two sentences the first time it appears.
- Leave `vault/Project/Learning.md` to me. Correct it only if I ask.

## Never
- Commit or push unless I ask.
- Put passwords, API keys or `.env` values in the code or the vault.
