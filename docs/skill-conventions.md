# Skill conventions

A Diyar skill is a self-contained knowledge pack for an AI agent. It lives in
`skills/<slug>/` and must work in Claude Code, Claude Desktop, Cursor, and any
client that reads Markdown. Skills teach judgment and workflow. Deterministic
work — arithmetic, parsing, validation, conversion — belongs in `@diyar/core`,
the `diyar` CLI, an MCP server, or a dependency-free script shipped inside the
skill. A skill must never ask the model to do math in its head.

## Layout

```
skills/<slug>/
├─ SKILL.md          entry point, always loaded when triggered
├─ references/*.md   deep material, loaded only when needed
├─ scripts/*.mjs     deterministic helpers, Node 20 ESM, zero dependencies
└─ sources.md        citation ledger
```

The directory name and the frontmatter `name` must match exactly.

## Frontmatter

```markdown
---
name: iran-money
description: Convert and present Iranian prices correctly in Toman, not Rial. Use when parsing Persian price strings, writing prices in Persian or English, handling میلیون/میلیارد shorthand, or working with VAT, installments, or payment amounts.
---
```

- `name`: lowercase, hyphenated, identical to the folder.
- `description`: what it does plus concrete triggers ("Use when ..."). Keep it
  under 1,024 characters. This is the only text an agent sees before loading
  the skill, so it must be specific enough to fire at the right moment.
- No other fields unless a client needs them.

## SKILL.md structure

1. Title and a one-paragraph scope: what "correct" means here.
2. **When to use** — triggers, and what is out of scope.
3. **Hard rules** — the things models reliably get wrong. One rule per line,
   each with the failure mode it prevents.
4. **Workflow** — numbered steps an agent can follow end to end.
5. **Examples** — at least three, including a wrong → right pair. Persian must
   be orthographically correct.
6. **Reference map** — which reference file to load, and when.
7. **Deterministic helpers** — the exact script, function, CLI command or MCP
   tool to run, and what it accepts.
8. **Sources** — short list; full ledger in `sources.md`.

Keep `SKILL.md` at or under 500 lines. Push long tables and background into
`references/`.

## Quality bar

- Every rule is actionable and testable. No "be natural" without saying how.
- Persian examples use ZWNJ, Persian `ی/ک`, and Persian digits where context
  requires them. Read them twice before saving.
- Reference only tools that exist in this repository. Check
  `packages/mcp-*/README.md` for real tool names. Anything planned is marked
  `(planned)`.
- Changing facts — laws, rates, fees, URLs, platform rules — carry a source
  and a retrieval date. If a source cannot be reached, say so and mark the
  fact low confidence instead of inventing it.
- Legal, tax, and payment skills are informational only. Include a clear
  "not professional advice" note and point to the official source.
- Never include secrets, tokens, or personal data. Never instruct captcha
  bypass, logged-in scraping, or terms-of-service evasion.

## Research and sources

- Use WebSearch and WebFetch. Prefer primary sources: Unicode and W3C specs,
  official Iranian portals, product documentation, and published standards.
- Fetch every page you cite. Record the title, URL, and `retrieved 2026-12-13`.
- Keep `sources.md` as a table: claim, source, URL, retrieval date, confidence.
- Distinguish stable rules from volatile facts. A checksum algorithm is stable;
  a tax rate is not.

## Scripts

- Plain Node 20 ESM, no dependencies, no network.
- One job. Read argv or stdin, write JSON to stdout, exit non-zero on bad input.
- Include known-answer vectors and a `--self-test` mode.
- Document usage in `SKILL.md` and keep the interface stable.

## Definition of done

- Frontmatter parses and `name` matches the folder.
- `SKILL.md` is 500 lines or fewer and follows the structure above.
- At least three examples, including one wrong → right pair.
- Every volatile fact has a source and retrieval date.
- Every script runs with plain `node` and passes its self-test.
- No nonexistent tool is referenced without `(planned)`.
- `pnpm exec prettier --check skills/<slug>` passes.
