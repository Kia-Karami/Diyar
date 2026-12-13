---
name: skill-slug
description: What this skill makes correct. Use when the user needs ..., ..., or ....
---

# Skill title

One paragraph: the problem this skill solves, who hits it, and what "correct"
means in this domain.

## When to use

- ...
- ...

Not for: ...

## Hard rules

1. **Rule.** Why it matters and the failure it prevents.
2. **Rule.** ...

## Workflow

1. ...
2. ...
3. Verify the result against the checklist before answering.

## Examples

| Wrong | Right | Why |
| ----- | ----- | --- |
| ...   | ...   | ... |

## Reference files

| File                | Load when |
| ------------------- | --------- |
| `references/....md` | ...       |

## Deterministic helpers

When the operation is arithmetic, parsing, validation, or conversion, run the
helper instead of doing it in-head:

- `scripts/....mjs` — input, output, exit codes.
- `@diyar/core` function or `diyar` command (mark `(planned)` if not shipped).
- MCP tool name (mark `(planned)` if not shipped).

## Sources

- Title — URL (retrieved 2026-12-13)
- Full ledger: `sources.md`
