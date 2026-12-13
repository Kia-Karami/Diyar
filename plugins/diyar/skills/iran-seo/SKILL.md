---
name: iran-seo
description: SEO for Persian-language sites targeting Iran: Persian keyword research and spelling variants, Google-first strategy, on-page structure, RTL technical SEO, canonical/hreflang, structured data, local SEO, and trust signals. Use when planning or auditing SEO for a Persian site, choosing Persian keywords or URLs, or fixing indexing and duplicate-content issues caused by Persian text variants.
---

# Persian SEO

Persian search has the same fundamentals as any SEO, plus three local traps:
the same query can be written several ways (Persian vs Arabic letters, ZWNJ vs
space, formal vs colloquial), the page is RTL, and trust signals specific to
Iran affect clicks and conversions. Correct here means one canonical page per
intent, Persian-first content that matches real queries, and technical markup
that survives normalization.

## When to use

- Planning SEO for a new Persian site or a Persian section of a bilingual site.
- Choosing keywords, titles, meta descriptions, headings, and URL slugs.
- Fixing indexing, duplicate pages, or cannibalization caused by Persian
  variants.
- Adding structured data for products, local businesses, articles, or FAQs.
- Auditing an existing Persian site's technical SEO.

Not for: paid search, social media growth, or content writing quality (use
`persian-writing`). For layout and bidi, see `persian-web-development`.

## Hard rules

1. **Optimize for Google first.** Google is the primary engine for Persian
   queries in practice. Iranian alternatives have negligible share; verify
   current market data before spending budget on them. Do not build a strategy
   around a local engine.

2. **Research keywords in the spellings users actually type.** Build a variant
   set for every seed:

   - Persian `ی/ک` vs Arabic `ي/ك`;
   - ZWNJ vs space: `لپ‌تاپ` / `لپ تاپ` / `لپتاپ`;
   - formal vs colloquial: `خرید` / `خریدن` / `می‌خوام بخرم`;
   - transliteration and English loans: `لپ تاپ` / `lap top` / `laptop`;
   - singular/plural and `های` forms.

   Use Google Keyword Planner, Google Trends (Iran), Search Console, and live
   SERP/autocomplete inspection. If a tool's Iran data is unavailable, say so
   rather than inventing volume.

3. **One page per intent, one canonical spelling.** Do not create separate pages
   for `ی`/`ي` variants. Pick one URL, canonicalize it, 301 the others, and keep
   one sitemap entry.

4. **Write Persian titles and descriptions for Persian queries.** Put the
   primary phrase near the start. Aim for roughly 50–60 characters for the title
   and 120–160 for the description, but prioritize clarity over exact counts.
   Do not leave an English title on a Persian page.

5. **Choose a deliberate URL strategy.** Either stable Latin transliterations/IDs
   (`/product/laptop-123`) or Persian slugs; do not mix arbitrarily. Persian
   slugs are percent-encoded and generate normalization duplicates; if you use
   them, normalize and redirect consistently.

6. **Declare language and direction.** `<html lang="fa" dir="rtl">` for
   Persian-first pages; `hreflang="fa-IR"` for the Persian version and
   `x-default` where appropriate. Self-canonical every indexable page.

7. **Make the content server-rendered or statically rendered.** Persian text in
   images, canvas, or client-only JavaScript is weak or invisible to search.
   Ensure Googlebot can fetch the HTML, CSS, and content without a login or a
   captcha.

8. **Normalize before comparing or generating pages.** For dedupe and internal
   search, map `ي→ی`, `ك→ک`, unify ZWNJ variants, strip diacritics/tatweel, and
   convert digits. Keep the original text for display. Use the
   `persian-normalization` skill when it is available.

9. **Use structured data that matches visible content.** Product/Offer,
   BreadcrumbList, Organization, LocalBusiness, Article, and FAQ only where
   eligible. Prices in `IRR` (Rial), availability, brand, SKU, image, and URL
   must match the page. Never fake ratings or reviews.

10. **Treat local SEO as real-world consistency.** Use the city/province in
    titles and content where the query is local, keep name/address/phone
    consistent in Persian and Latin, and publish a contact page. Google Business
    Profile features can be limited for Iran; verify what is available in the
    account instead of assuming.

11. **Build trust signals that Iranian buyers look for.** E-namad badge linked
    to its verification page, clear business identity, terms, return policy,
    real support contact, and author/company credentials. These affect
    click-through and conversion even when they are not direct ranking factors.

12. **Measure with the tools that actually work.** Search Console, server logs,
    and rank tracking for Persian queries. Access to some Google tools from Iran
    may require a workaround; document it. Do not trust a rank tool's Iran data
    without checking it against a real SERP.

13. **Do not use black-hat localization tricks.** No doorway pages per city, no
    keyword-stuffed variant pages, no cloaking, no fake reviews, no expired-domain
    abuse. Persian variants are not a reason to multiply thin pages.

## Workflow

1. Define the audience, the intent, and the money pages.
2. Build a keyword set with variants and map each intent to one URL.
3. Audit existing URLs for duplicates, cannibalization, and canonical mistakes.
4. Write or revise titles, descriptions, headings, and body copy in Persian.
5. Implement technical SEO: `lang`/`dir`, canonical, hreflang, sitemap, robots,
   rendering, internal links.
6. Add structured data and validate it against the visible page.
7. Add local and trust signals.
8. Measure, then iterate on queries with impressions but weak clicks, and pages
   with rankings but poor conversion.

## Examples

| Wrong                                       | Right                                             | Why                                                       |
| ------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------- |
| Two pages for `لپ‌تاپ` and `لپ تاپ`         | One canonical page, 301 the other                 | They target the same intent and split signals.            |
| English `<title>` on a Persian page         | Persian title with the primary phrase first       | The query and the snippet must match the user's language. |
| `keyword1, keyword2, keyword3` in the title | One natural phrase plus the brand                 | Stuffed titles read as spam and get rewritten.            |
| Persian text baked into a hero image        | Real HTML text with the image as decoration       | Search and accessibility cannot read the image.           |
| `priceCurrency: "IRT"` or a bare number     | `priceCurrency: "IRR"` with the Rial amount       | IRT is not ISO; structured data needs a valid currency.   |
| A page per city with identical copy         | One page plus genuinely local content, or no page | Doorway pages are thin and risky.                         |
| Copying a competitor's meta description     | Original description matching the page            | Duplicate snippets are ignored or rewritten.              |

## Reference files

| File                                     | Load when                                                           |
| ---------------------------------------- | ------------------------------------------------------------------- |
| `references/persian-keyword-research.md` | Variant sets, tools, intent mapping, title/meta patterns.           |
| `references/technical-seo-rtl.md`        | Rendering, canonical/hreflang, URLs, sitemap, CWV, audit checklist. |
| `references/structured-data.md`          | JSON-LD examples and validation rules for Iranian commerce.         |

## Deterministic helpers

Use code for variant normalization and dedupe; do not eyeball it:

```bash
node -e "const z=String.fromCharCode(0x200c); const n=s=>s.replace(/ي/g,'ی').replace(/ك/g,'ک').replace(new RegExp(z,'g'),' ').replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-0x06F0)); console.log(n('خرید لپ‌تاپ ۱۲۳'))"
node -e "const z=String.fromCharCode(0x200c); const re=new RegExp(z,'g'); console.log(['لپ‌تاپ','لپ تاپ','لپتاپ'].map(s=>s.replace(re,' ')))"
```

Planned, not shipped as of 2026-12-13:

- `@diyar/core` full Persian normalization (planned).
- `diyar` CLI SEO helpers (planned).

## Sources

- Google Search Central — international/localized versions and hreflang:
  https://developers.google.com/search/docs/specialty/international/localized-versions
  (standard guidance; not fetched in this run)
- Google Search Central — structured data:
  https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data
  (standard guidance; not fetched in this run)
- Runtime normalization snippets verified on Node 24.4.1 (2026-12-13).
- Full ledger, including market-share uncertainty: `sources.md`
