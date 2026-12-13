# Technical SEO for Persian and RTL sites

## Document head

```html
<!doctype html>
<html lang="fa" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>عنوان فارسی صفحه | برند</title>
    <meta name="description" content="توضیح فارسی و یکتا برای این صفحه." />
    <link rel="canonical" href="https://example.ir/products/laptop-123" />
    <link rel="alternate" hreflang="fa-IR" href="https://example.ir/products/laptop-123" />
    <link rel="alternate" hreflang="en" href="https://example.ir/en/products/laptop-123" />
    <link rel="alternate" hreflang="x-default" href="https://example.ir/products/laptop-123" />
  </head>
</html>
```

Rules:

- One canonical per indexable page; self-canonical by default.
- `hreflang` values are language or language-region tags (`fa-IR`, `en`).
- Do not point `hreflang` at a redirect, a 404, or a noindex page.
- Set `lang` and `dir` correctly even if you do not use `hreflang`.

## Rendering

- Prefer server-side rendering or static generation for indexable content.
- If you use client rendering, verify the rendered HTML in the browser and with
  Google's URL Inspection / Rich Results tools. Persian text that only exists
  after a click or a login is not reliably indexable.
- Do not block CSS or JS that the page needs to render.
- Avoid infinite scroll as the only way to reach product pages; provide
  paginated or linked URLs.
- Keep content in HTML, not images, canvas, or PDF-only pages.

## URLs and duplicates

- Pick one strategy: Latin transliteration/IDs or Persian slugs. Document it.
- Persian slugs are percent-encoded in the URL bar and in analytics; they also
  invite normalization duplicates. Normalize before generating and redirecting.
- Strip tracking parameters with canonical or server-side rules where they
  create duplicates.
- Collapse variant duplicates (`ی/ي`, `ک/ك`, ZWNJ/space) to one URL with a 301.
- Keep one sitemap entry per canonical URL.
- Use lowercase Latin slugs; avoid underscores and spaces.

## Sitemap and robots

- Include canonical, indexable, 200-status URLs only.
- Exclude search results, filters that create infinite combinations, cart,
  checkout, and account pages.
- Declare the sitemap in `robots.txt`.
- Do not rely on `noindex` plus canonical to fix a duplicate; pick one signal.
- Check the sitemap after large catalog changes.

## Core Web Vitals and Persian fonts

- Self-host the Persian font as WOFF2 with `font-display: swap`.
- Preload only the weights used above the fold; avoid loading every weight.
- Use `size-adjust`/fallback metrics where possible to reduce layout shift.
- Subset the font to Persian + Latin + digits if the tooling supports it.
- Test on a mid-range Android phone on an Iranian mobile network, not only on
  desktop.

## Mobile and RTL

- Mobile-first layout; test 320 px width.
- Use logical CSS properties so the layout mirrors correctly.
- Do not hide content on mobile that the desktop version relies on.
- Keep tap targets at least 44×44 CSS pixels.
- Test forms with Persian and Arabic-Indic digits.

## Internal linking

- Use descriptive Persian anchor text: `راهنمای خرید لپ‌تاپ گیمینگ`, not `اینجا`.
- Link category → product → guide and back.
- Avoid orphan pages; every product should be reachable within a few clicks.
- Keep navigation labels stable across the site.

## Structured data

- Product/Offer, BreadcrumbList, Organization, LocalBusiness, Article, FAQ
  where eligible.
- Mark up only visible content.
- Prices in `IRR` (Rial); convert Toman consistently before generating JSON-LD.
- Do not fake ratings, reviews, stock, or discounts.

See `references/structured-data.md` for examples.

## Audit checklist

- [ ] `lang` and `dir` correct on every locale.
- [ ] Canonical present and self-referential on indexable pages.
- [ ] `hreflang` correct, reciprocal, and pointing at 200 URLs.
- [ ] One URL per intent; variants 301 to the canonical.
- [ ] Server-rendered content; no login wall for indexable pages.
- [ ] Sitemap contains canonical URLs only; robots.txt declares it.
- [ ] Titles and descriptions are Persian, unique, and match the page.
- [ ] Structured data validates and matches visible content.
- [ ] Mobile layout and fonts pass CWV on a realistic device/network.
- [ ] Internal links use descriptive Persian anchors.
- [ ] Trust signals (identity, contact, e-namad, policies) are present.
- [ ] Search Console shows the pages indexed and the queries tracked.
