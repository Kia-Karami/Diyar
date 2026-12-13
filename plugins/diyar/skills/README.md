# Diyar skills

27 portable knowledge packs that make AI agents correct at Persian and Iranian
work. Each skill is a `SKILL.md` entry point plus optional reference files,
source ledgers, and dependency-free Node scripts for deterministic operations.

Skills teach judgment: register, phrasing, workflow, and what to check. They
never do arithmetic or validation in the model's head — every deterministic
operation ships as a script (or points at `@diyar/core` and an MCP tool once
those exist).

## Install

Claude Code discovers project skills in `.claude/skills/`. Copy or symlink the
skills you want:

```bash
mkdir -p .claude/skills
ln -s ../../skills/persian-writing .claude/skills/persian-writing
```

Cursor and Claude Desktop adapters are next; until then, point them at the same
folders. Scripts require Node.js 20 or later and no dependencies.

## Catalog

### Language and text

| Skill                             | What it makes correct                                                                                 |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `persian-writing`                 | Natural prose and UI copy: ZWNJ, Persian `ی/ک` vs Arabic `ي/ك`, punctuation, register, translationese |
| `persian-official-correspondence` | Letters, emails, administrative tone, honorifics, reusable templates                                  |
| `persian-normalization`           | Canonical text for search and matching: variants, ZWNJ, digits (`scripts/normalize.mjs`)              |
| `persian-transliteration`         | Persian ↔ Latin names, terms, URLs and slugs (`scripts/slug.mjs`)                                     |
| `persian-typography`              | RTL/bidi, mixed Latin-Persian text, numerals in UI, font licensing, CSS                               |

### Numbers, dates, data

| Skill               | What it makes correct                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------- |
| `persian-numbers`   | Digits, separators `٬`/`٫`, ordinals, fractions, `میلیون/میلیارد` (`scripts/numbers.mjs`) |
| `jalali-dates`      | Jalali ↔ Gregorian, leap years, month lengths, relative dates (`scripts/jalali.mjs`)      |
| `iran-money`        | Toman vs Rial, price parsing, shorthand, VAT input, installments (`scripts/money.mjs`)    |
| `iran-data-formats` | کد ملی، شناسه ملی، کد پستی، شبا، bank card, mobile, plates (`scripts/validate.mjs`)       |

### Places and contact

| Skill            | What it makes correct                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| `iran-locations` | Provinces, cities, Tehran neighbourhoods, address format, Neshan (`scripts/lookup-area-code.mjs`)                 |
| `iran-phone-sms` | Mobile/landline prefixes, Kavenegar templates, SMS encoding (`scripts/parse-phone.mjs`, `scripts/sms-length.mjs`) |

### Web and software

| Skill                     | What it makes correct                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| `persian-web-development` | RTL layout, Zarinpal/IDPay/NextPay, Kavenegar OTP, `.ir` domains, hosting, e-namad, accessibility |
| `persian-localization`    | `Intl` collation and plurals, Jalali formatting, bidi, translation-test matrix                    |
| `iran-web-compliance`     | E-namad, Persian legal pages, VAT display, disclosure, consent norms                              |
| `iran-seo`                | Persian keyword variants, canonical/301 policy, RTL technical SEO, structured data                |

### Design and media

| Skill                       | What it makes correct                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| `persian-graphic-design`    | Persian letterforms, calligraphy styles, identity design, critique checklist             |
| `iran-print-production`     | Card/A-series sizes, bleed, CMYK, paper, preflight (`scripts/print-spec.mjs`)            |
| `persian-content-marketing` | Instagram/Telegram/Aparat copy, holiday calendar, captions (`scripts/caption-check.mjs`) |
| `persian-video-subtitling`  | Line length, CPS, timing, RTL rendering, SRT/ASS (`scripts/cps.mjs`)                     |

### Business and work

| Skill                | What it makes correct                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `iran-freelancing`   | Ponisha/Karlancer/Parscoders, proposals, pricing, client communication (`scripts/quote.mjs`) |
| `iran-invoicing-tax` | فاکتور رسمی, سامانه مودیان, VAT, deadlines, records (`scripts/vat.mjs`)                      |
| `iran-contracts`     | Clause checklist, contract template, red flags, dispute venues                               |
| `iran-company-setup` | Company types, registration steps, post-registration obligations                             |
| `iran-hr-employment` | قانون کار, insurance, عیدی/سنوات, leave, termination (`scripts/entitlements.mjs`)            |

### Commerce

| Skill           | What it makes correct                                                                   |
| --------------- | --------------------------------------------------------------------------------------- |
| `iran-shopping` | Digikala/Torob/Divar workflows, trust signals, affiliate disclosure, ranking neutrality |
| `iran-payments` | Zarinpal tools, payment rails, Sheba, status codes, secret handling                     |

### Culture

| Skill          | What it makes correct                                                     |
| -------------- | ------------------------------------------------------------------------- |
| `iran-culture` | Holiday calendar, greetings and titles, business etiquette, sensitivities |

## Anatomy

```
skills/<slug>/
├─ SKILL.md          entry point, loaded when the description triggers
├─ references/*.md   depth, loaded only when needed
├─ scripts/*.mjs     deterministic helpers, Node 20 ESM, zero dependencies
└─ sources.md        claim ledger with URLs, dates, and confidence
```

Every `SKILL.md` follows the structure in
[`docs/skill-conventions.md`](../docs/skill-conventions.md): when to use, hard
rules, workflow, examples, reference map, deterministic helpers, sources.
Start new skills from [`_template/SKILL.md`](_template/SKILL.md).

## Verification status

- Frontmatter names match folder names; all entry points are under 500 lines.
- All 15 scripts pass `--self-test`; invalid input exits non-zero.
- Prettier formatting is enforced with the repository's config.
- Volatile facts (rates, fees, deadlines, platform limits, operator prefixes)
  are deliberately unstated where the source could not be fetched, and are
  queued in each skill's `sources.md`. Do not quote those numbers until they
  are verified against the official source for the current year.
