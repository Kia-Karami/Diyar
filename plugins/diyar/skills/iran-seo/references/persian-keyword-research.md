# Persian keyword research

## Build a variant set for every seed

Persian queries vary by letter form, spacing, register, and transliteration.
Generate variants before you decide a page's target.

| Variant type               | Example                                    |
| -------------------------- | ------------------------------------------ |
| Persian vs Arabic letters  | `کتاب` / `كتاب`, `یخچال` / `يخچال`         |
| ZWNJ vs space vs joined    | `لپ‌تاپ` / `لپ تاپ` / `لپتاپ`              |
| Formal vs colloquial       | `خرید` / `خریدن` / `می‌خوام بخرم`          |
| Singular / plural          | `گوشی` / `گوشی‌ها`                         |
| Transliteration / loanword | `لپ تاپ` / `لپ‌تاپ` / `laptop` / `lap top` |
| Word order                 | `قیمت گوشی سامسونگ` / `گوشی سامسونگ قیمت`  |
| Question form              | `چطور` / `چگونه` / `راهنمای`               |
| Local modifier             | `در تهران` / `تهران` / `نزدیک من`          |

Do not create a page per variant. Add the variants to one page's copy, FAQ, and
internal links, and let the canonical page serve the cluster.

## Tools

- **Google Keyword Planner** — set location to Iran and language to Persian.
  Volumes are bucketed and can be sparse for niche terms.
- **Google Trends** — compare variants and seasonality (for example Nowruz,
  back-to-school, Ramadan).
- **Google Search Console** — the best source of real queries once the site has
  impressions. Filter by page and country.
- **SERP and autocomplete inspection** — search the exact variant, note the
  featured snippets, People Also Ask, shopping results, and local pack.
- **Torob / Digikala search suggestions** — useful for product-query phrasing,
  not for general search volume. The repository's `torob_get_suggestions` and
  `digikala_get_suggestions` tools expose this.
- **Neshan place search** — local intent, not keyword volume (`neshan_search_places`).

Caveats:

- Some Google tools are hard to access from Iran; document the workaround used
  and do not present estimated volume as measured traffic.
- Local rank trackers can be unreliable for Iran. Cross-check a sample against a
  real SERP.
- A low-volume Persian query can still be commercially valuable; do not optimize
  for volume alone.

## Intent map

| Intent        | Query shape                           | Page type                 |
| ------------- | ------------------------------------- | ------------------------- |
| Informational | `چیست`, `چطور`, `راهنما`, `مقایسه`    | Guide, comparison, FAQ    |
| Commercial    | `بهترین`, `قیمت`, `خرید`              | Category, buying guide    |
| Transactional | `خرید آنلاین`, `سفارش`, brand + model | Product, checkout         |
| Local         | `نزدیک من`, `در تهران`, `آدرس`        | Location/service page     |
| Navigational  | Brand or exact product                | Home, product, brand page |

One page should own one primary intent. If a page competes with itself for
several intents, split it deliberately or consolidate it.

## Title patterns

```text
[Primary phrase] | [Differentiator] | [Brand]
خرید لپ‌تاپ گیمینگ با قیمت روز | [Brand]
قیمت و مشخصات گوشی سامسونگ گلکسی A55 | [Brand]
راهنمای انتخاب یخچال فریزر برای خانه کوچک | [Brand]
```

Rules:

- Primary phrase first.
- Natural Persian, not a comma-separated keyword list.
- Include the city only when the intent is local.
- Do not duplicate the brand twice.
- Match the page's actual content; a title that overpromises gets rewritten or
  hurts trust.

## Meta description patterns

```text
[Benefit] + [proof/feature] + [action]. [Brand]
```

Example:

```text
لپ‌تاپ‌های گیمینگ با گارانتی معتبر و ارسال سریع. مشخصات و قیمت روز را ببینید و سفارش دهید.
```

Descriptions are not a direct ranking factor, but they affect click-through.
Write a distinct description per page; do not paste the first paragraph.

## Content structure

- One `<h1>` matching the primary intent.
- `<h2>` sections that answer the next questions: price, specs, comparison,
  delivery, warranty, returns.
- Short paragraphs; Persian readers scan.
- A real FAQ block for long-tail questions, with answers on the page.
- Internal links with descriptive Persian anchors, not `اینجا کلیک کنید`.
- Images with Persian alt text that describes the product, not a keyword dump.
- Tables for specs and comparisons; keep them HTML, not images.

## Measurement

- Track impressions, clicks, and average position per query cluster in Search
  Console.
- Watch for pages with high impressions and low CTR: rewrite the title/description.
- Watch for queries where a page ranks but does not convert: fix intent match,
  price clarity, trust signals, or the offer.
- Keep a dated keyword map so you can see when a variant or intent changes.

## Example keyword map

For an online laptop store:

| Cluster         | Primary                | Variants                                             | Page                        |
| --------------- | ---------------------- | ---------------------------------------------------- | --------------------------- |
| Gaming laptops  | `خرید لپ تاپ گیمینگ`   | `لپ‌تاپ گیمینگ`, `laptop gaming`, `قیمت لپ تاپ بازی` | Category                    |
| Student laptops | `لپ تاپ دانشجویی`      | `لپ‌تاپ دانشجویی`, `لپ تاپ برای دانشگاه`             | Category                    |
| Brand model     | `قیمت لپ تاپ ایسوس`    | `لپ‌تاپ asus`, `ایسوس`                               | Brand page                  |
| Buying guide    | `چطور لپ تاپ بخریم`    | `راهنمای خرید لپ تاپ`, `انتخاب لپ تاپ`               | Guide                       |
| Local           | `خرید لپ تاپ در تهران` | `لپ تاپ تهران`, `فروشگاه لپ تاپ تهران`               | Location page, only if real |
