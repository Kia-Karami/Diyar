---
name: persian-web-development
description: Build web products for Iranian users with correct RTL layout, Persian typography and digits, bidi-safe mixed text, Iranian payment gateways, SMS OTP, .ir domains, hosting, and e-namad. Use when building or reviewing an Iranian-facing site or app, adding Persian/RTL support, integrating Zarinpal, IDPay, NextPay, or Kavenegar, or debugging Persian layout, direction, or form input.
---

# Persian web development

Iranian users get a broken experience when a product treats Persian as "English
with different words". Correct here means: the document direction is real (not
`text-align: right`), mixed Persian/Latin text stays readable, numbers and dates
use Iranian conventions, money is unambiguous, payments are verified
server-side, and Iranian network and compliance realities are handled up front.

## When to use

- Building or reviewing a site or app for Iranian users, in Persian or bilingual.
- Adding RTL/Persian support to an existing LTR product.
- Integrating an Iranian payment gateway or SMS OTP.
- Choosing fonts, digits, date formatting, or form input behavior for Persian.
- Debugging mirrored layouts, punctuation in mixed text, clipped Persian text,
  or wrong prices.

Not for: general Persian copywriting (use `persian-writing`), translation
quality, or legal/tax advice (use `iran-web-compliance`).

## Hard rules

1. **Set direction on the document, not on a div.** Use
   `<html lang="fa" dir="rtl">` for a Persian-first page, or `dir="rtl"` on the
   smallest correct container for a bilingual page. `text-align: right` does not
   flip bidi order, scrollbars, form controls, or flex/grid placement, so it
   produces half-mirrored layouts.

2. **Use CSS logical properties for anything directional.** Prefer
   `margin-inline-start`, `padding-inline-end`, `inset-inline`, `border-inline`,
   `text-align: start/end`, and `float: inline-start`. Reserve physical
   `left`/`right` for things that must not mirror, such as a fixed side rail the
   design intentionally keeps on one side.

3. **Isolate mixed-direction runs.** Wrap emails, URLs, phone numbers, card
   numbers, Latin brand names, and code in `<bdi dir="ltr">` or apply
   `unicode-bidi: isolate`. Without isolation, a trailing `.` or `:` can jump to
   the wrong end and a number can split around adjacent punctuation.

4. **Apply `dir="auto"` to user-generated content.** Names, comments, addresses,
   and search queries may be Persian, English, or mixed. Let the first strong
   character decide; never force `dir="rtl"` on user text.

5. **Store unlocalized data; localize at the edge.** Keep ISO-8601 Gregorian
   dates and Latin-digit numbers in APIs, databases, URLs, IDs, and logs. Format
   only when rendering. Localized dates and Persian digits in storage break
   sorting, filtering, and comparisons.

6. **Use `Intl` for numbers, not hand-written separators.** `new
Intl.NumberFormat('fa-IR').format(1234567.89)` renders `۱٬۲۳۴٬۵۶۷٫۸۹` (Persian
   digits, U+066C thousands, U+066B decimal). Hard-coded `,` and `.` are wrong for
   Persian UI. Keep Latin digits where the value is a machine identifier (order
   number, national ID, IBAN) and be consistent about that policy.

7. **Use the Persian calendar explicitly for display.** `new
Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'long' }).format(date)`
   renders `۲۲ آذر ۱۴۰۵` for 2026-12-13. `fa-IR` already resolves to the Persian
   calendar and `arabext` digits in current ICU, but stating `-u-ca-persian`
   keeps the intent visible and survives runtime changes. Never convert Jalali
   dates by hand.

8. **Self-host Persian fonts.** Vazirmatn is SIL OFL 1.1 and is the safe
   default. Serve WOFF2 with `font-display: swap` and a `unicode-range` subset.
   Do not hotlink Google Fonts for an Iran-facing product: it adds a foreign
   dependency that is slow or unreachable on some Iranian networks. IRANSans is
   a commercial font sold by FontIran; do not ship it without a license.
   Test at least one fallback (`system-ui`, `Tahoma`) before the webfont loads.

9. **Give Persian text room.** Use line-height around 1.6–1.9 for body text,
   avoid negative letter-spacing, and test long words, ZWNJ words, and
   parentheses. Persian ascenders/descenders and the `گ`, `چ`, `ژ`, `پ` tails
   clip in tight fixed-height buttons and table rows.

10. **Normalize digits and letter variants before validation or search.**
    Convert Persian (`۰-۹`), Arabic-Indic (`٠-٩`), and Latin digits to one form
    before parsing. Treat `ي`/`ك` (Arabic) as `ی`/`ک` (Persian) for matching and
    search, but keep the user's original text for display. ZWNJ variants
    (`می‌رود` vs `میرود`) should match for search and differ for display.

11. **Create payments server-side; verify server-side.** Build the request on
    your server, store the returned authority, redirect the buyer to the
    gateway, and on return verify the exact authority and amount before
    fulfilling. Never trust the callback's `Status=OK` or a client-supplied
    amount. Treat a verification network failure as pending, not paid.
    Zarinpal's v4 API accepts `currency: "IRR"` or `"IRT"`; if you use Toman,
    convert explicitly (`Rial = Toman × 10`) and show both in logs, never in the
    UI.

12. **OTP is server-generated and single-use.** Generate the code on the
    server, store only a hash with an expiry (typically 2–5 minutes), allow a
    small number of attempts, rate-limit per number and per IP, and invalidate
    on success. Never log, echo, or send the code back in an API response.
    Kavenegar's OTP flow uses a pre-approved template through
    `verify/lookup.json`; a Persian SMS is UCS-2, so roughly 70 characters fit
    one segment (check the current Kavenegar billing rules).

13. **Plan for `.ir` and Iranian infrastructure.** `.ir` domains are registered
    through IRNIC (`nic.ir`) or an accredited registrar. Individuals get one
    account per national ID; legal entities register with their national ID and
    official documents. Registration terms are 12 or 60 months. Domain names use
    Latin letters, digits, and hyphens, 3–63 characters, with no leading or
    trailing hyphen. Prefer Iranian hosting/CDN for domestic latency, and test
    critical flows from inside Iran.

14. **Display e-namad honestly.** If the business has the Electronic Commerce
    Symbol (نماد تجارت الکترونیکی), render the issued badge and link it to its
    verification page. Never fabricate, recolor, or hotlink another business's
    badge. The symbol is issued only by the E-Commerce Development Center
    (مرکز توسعه تجارت الکترونیکی), Ministry of Industry, Mine and Trade.

15. **RTL does not relax accessibility.** Persian text needs `lang="fa"` on the
    relevant element, logical focus order, visible focus, contrast that meets
    WCAG 2.2 AA, and touch targets around 44×44 CSS pixels. Test with a screen
    reader that announces Persian correctly.

## Workflow

1. Decide the locale model: Persian-only, bilingual, or user-switchable. Set
   `lang` and `dir` per locale at the document level.
2. Build layout with logical properties and test both directions before adding
   features. Fix flex/grid assumptions now, not later.
3. Choose a font strategy: self-hosted Vazirmatn (or a licensed alternative),
   WOFF2, subset, fallback stack.
4. Centralize formatting in one module: numbers, currency, dates, relative time.
   Use `Intl` with `fa-IR` and the Persian calendar; keep storage unlocalized.
5. Normalize user input at the boundary: digits, `ي/ك`, ZWNJ, whitespace. Keep
   the original for display.
6. Integrate payments and OTP server-side. Write down the amount unit (Toman or
   Rial) next to every field and verify it in tests.
7. Test the matrix: Persian-only, mixed Persian/Latin, long names, numbers with
   separators, dates around Nowruz, `۰` vs `0`, and forms with LTR values.
8. Check compliance surfaces: e-namad badge, terms, privacy, return policy,
   price display. See `iran-web-compliance`.
9. Test on an Iranian network or with realistic latency; remove dependencies
   that are slow or blocked there.

## Examples

| Wrong                                            | Right                                                              | Why                                                                |
| ------------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `<body style="text-align: right">`               | `<html lang="fa" dir="rtl">`                                       | Alignment does not flip bidi order, controls, or layout direction. |
| `margin-left: 16px`                              | `margin-inline-start: 16px`                                        | Mirrors correctly in both directions.                              |
| `price.toLocaleString('en-US') + ' تومان'`       | `` `${new Intl.NumberFormat('fa-IR').format(price)} تومان` ``      | Persian digits and separators, not US formatting.                  |
| `شماره تماس: 09123456789.`                       | `شماره تماس: <bdi dir="ltr">09123456789</bdi>.`                    | Keeps the number intact and the full stop at the sentence end.     |
| Hand-written Jalali conversion                   | `Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'long' })` | Leap years and month lengths are easy to get wrong.                |
| `<link href="https://fonts.googleapis.com/...">` | Self-hosted Vazirmatn WOFF2                                        | Foreign font CDNs are a latency and availability risk in Iran.     |
| `if (status === 'OK') fulfill()`                 | Verify authority + amount on the server, then fulfill              | The callback is user-controlled and can be replayed.               |

## Reference files

| File                                       | Load when                                                                     |
| ------------------------------------------ | ----------------------------------------------------------------------------- |
| `references/rtl-and-bidi.md`               | Layout, CSS logical properties, mixed text, forms, icons, testing.            |
| `references/payments-and-otp.md`           | Zarinpal/IDPay/NextPay flow, amount units, Kavenegar OTP, security checklist. |
| `references/domains-hosting-compliance.md` | `.ir` registration, hosting/CDN, e-namad display, price display.              |

## Deterministic helpers

Do not do number, date, or currency arithmetic in your head. Run the formatting
in the runtime:

```bash
node -e "console.log(new Intl.NumberFormat('fa-IR').format(1234567.89))"
node -e "console.log(new Intl.DateTimeFormat('fa-IR-u-ca-persian',{dateStyle:'long'}).format(new Date('2026-12-13')))"
```

Existing MCP tools in this repository:

- `zarinpal_create_payment` — creates a payment link; inputs are in Toman.
- `zarinpal_verify_payment` — verifies an existing payment; requires `confirm: true`.
- `kavenegar_send_otp` — sends through a Kavenegar verification template; requires `confirm: true`.
- `neshan_geocode` / `neshan_reverse_geocode` — maps for Iranian addresses.

Planned, not shipped as of 2026-12-13:

- `@diyar/core` Persian normalization and digit conversion beyond `convertDigits` (planned).
- `diyar` CLI date/number commands (planned).

## Sources

- Vazirmatn — https://github.com/rastikerdar/vazirmatn (retrieved 2026-12-13)
- FontIran IRANSans licensing — https://fontiran.com/fonts/iransans/ (retrieved 2026-12-13)
- IRNIC FAQ — https://www.nic.ir/faq (retrieved 2026-12-13)
- Zarinpal gateway docs — https://docs.zarinpal.com/paymentGateway/connectToGateway.html (retrieved 2026-12-13)
- Kavenegar REST docs — https://kavenegar.com/rest.html (retrieved 2026-12-13)
- E-namad — https://enamad.ir/About (retrieved 2026-12-13)
- Runtime behavior verified on Node 24.4.1; full ledger in `sources.md`.
