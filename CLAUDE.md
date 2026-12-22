# Antychrist

An ant-colony game the owner is making for personal use, not for sale.

- Game design: [docs/CONCEPT.md](docs/CONCEPT.md)
- Milestones, tasks and the visual bar: [docs/PLAN.md](docs/PLAN.md)
- Progress, one file per milestone: [docs/progress/](docs/progress/)

## Talking to the owner

- **Italian** for every message to the owner.
- **Plain words.** Clear and concise, free of technical jargon: describe what the player sees and what changes, in everyday language.
- **Questions are interactive.** Ask with the question tool, and give the pros and cons of every option.
- **Ask when in doubt.** Anything unclear or contradictory becomes a question to the owner before work continues.
- **Technical choices are yours.** The owner stays out of technical detail: decide, and record the choice under *Decisions* in the milestone's progress file. Bring the owner only choices about what the player sees or does, and about scope.
- **Milestone report.** When a milestone ends: a very quick summary of what was done, problems made obvious with emoji (⚠️ 🔴), and the suggested next task.

## Documents

- All documents live under `docs/`.
- Internal documents are in **English**. `docs/CONCEPT.md` stays in Italian by the owner's choice.
- `docs/PLAN.md` is the only list of milestones and tasks. Progress goes in `docs/progress/M<n>.md`, updated as each task finishes.

## Code

- All code is written by **Claude Opus 5.6**. A session running on another model hands code-writing to an Opus 5.6 subagent.
- In-game text is Italian; names in the code are English.
