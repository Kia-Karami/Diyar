---
name: iran-payments
description: Explain and operate Iranian payment flows safely with Zarinpal. Use when creating a payment link, verifying a payment, explaining Shaparak, PSPs, or card-to-card transfers, checking a Sheba/IBAN, or answering whether a payment succeeded.
---

# Iranian payments

Iranian payments run on a national switch (Shaparak) with bank PSPs and gateway
aggregators such as Zarinpal. Diyar's Zarinpal MCP can create a payment link,
verify a payment, list unverified payments, and explain the gateway. It never
moves money by itself and never handles card secrets.

"Correct" here means: the amount is in the right unit, a link is not a payment,
"paid" is never claimed without server-side verification, and no card secret
ever enters the model context.

> This skill is informational, not financial or legal advice. For disputes,
> refunds, or settlement, use the merchant panel and the PSP's official support.

## When to use

- Creating a payment link for an amount the user explicitly states.
- Verifying a payment the user explicitly asks about, with its authority and
  exact amount.
- Listing unverified payments or explaining gateway setup.
- Explaining Shaparak/PSP, card-to-card, Sheba/IBAN, or payment statuses.
- Answering "did my payment go through?"

Not for: refunds, reversals, chargebacks, subscriptions, saved cards, or
transaction inquiry — the MCP server does not cover them. Do not invent a
process for them.

## Hard rules

1. **Never accept card secrets.** Never ask for or repeat a full card number
   (PAN), CVV2, expiry date, PIN, password, OTP, or track data. A masked PAN
   such as `6037-****-1234` is allowed for last-four matching. See
   `references/security.md`.
2. **Amounts are Toman at the tool, Rial at the API.** Every tool input is
   Toman; the server converts (`amount_rial = amount_toman × 10`) and returns
   both. Maximum is 100,000,000 Toman (Zarinpal's documented limit, error
   `-41`). Never hand-convert a returned amount.
3. **Creating a link is not a payment.** `zarinpal_create_payment` only creates
   a pending authority. Show `payment_url`; do not say money was charged.
4. **Verify only on explicit request, for that payment.** Require the exact
   `authority` and the exact `amount_toman` used to create it, and pass
   `confirm: true`. Never verify proactively, in a loop, or for a payment the
   user did not ask about.
5. **`verified: true` only for code `100` or `101`.** `101` means already
   verified — not a second payment. `-50` means amount mismatch; nothing was
   verified. An unknown code is not success.
6. **A callback `Status=OK` is not proof.** Zarinpal redirects with
   `Authority` and `Status`; only a server-side verify confirms the payment.
7. **Never claim a refund.** Refunds and reversals are outside the MCP server;
   say so and point to the merchant panel or PSP support.
8. **Sheba/IBAN validation is delegated.** The format is `IR` plus 24 digits
   (26 characters total) and the checksum is ISO 13616 mod-97. Use the
   `iran-data-formats` skill for validation; do not guess or reimplement it
   here.
9. **Card-to-card is irreversible.** Before any transfer, confirm the recipient
   name and the card's last four digits with the user; keep the receipt. Never
   instruct a transfer from a lookup alone.
10. **No secrets in output.** Merchant IDs live in environment variables. Never
    echo, log, or commit `ZARINPAL_MERCHANT_ID`.

## Workflow

### Create a payment link

1. Confirm the amount in Toman, the description, and the callback URL (the tool
   falls back to `ZARINPAL_CALLBACK_URL`).
2. Call `zarinpal_create_payment` with `amount_toman`, `description`, and
   optional `callback_url`, `mobile`, `email`, `order_id`.
3. Show `payment_url` and say no money has moved yet.
4. Explain the next step: the buyer pays on Zarinpal's page; Zarinpal redirects
   to the callback with `Authority` and `Status`; if `Status=OK`, verify with the
   same authority and exact amount.

### Verify a payment

1. Get the `authority` and the exact `amount_toman` from the user or the
   callback. Do not infer either.
2. Call `zarinpal_verify_payment` with `confirm: true` and optionally a masked
   `card_pan` for last-four matching.
3. Interpret: `100` or `101` → `verified: true`; record `ref_id` for `100`.
   `101` → already verified. `-50` → amount mismatch, nothing verified. Other
   codes → report the code and message; do not assume success.
4. Never repeat verification to "double-check" a success; `101` is expected.

### Explain or inspect

- `zarinpal_get_gateway_info` — configured/sandbox status, endpoints, flow, env
  vars, panel and docs links. Works even before setup.
- `zarinpal_list_unverified` — latest unverified payments, 20 per local page;
  Zarinpal itself returns at most the latest 100 and documents no pagination.

## Examples

| Wrong                                                               | Right                                                                             | Why                                  |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------ |
| «پرداخت با موفقیت انجام شد» — because the callback said `Status=OK` | «اول باید پرداخت را تأیید کنم؛ کد Authority و مبلغ دقیق را بده.»                  | Redirect status is not verification  |
| «دوباره تأیید می‌کنم تا مطمئن شوم» after a successful verify        | «کد ۱۰۱ یعنی قبلاً تأیید شده؛ پرداخت دوم نیست.»                                    | `101` is already verified            |
| «شماره کارت و CVV2 را بفرست»                                        | «هرگز CVV2 یا رمز دوم را در چت نفرست؛ پرداخت را در درگاه خود زرین‌پال انجام بده.» | Secrets never enter model context    |
| «مبلغ ۵۰۰٬۰۰۰ ریال» for a 500,000 Toman request                     | «۵۰۰٬۰۰۰ تومان (۵٬۰۰۰٬۰۰۰ ریال)»                                                  | Tools take Toman; the API takes Rial |

Persian prompts that map cleanly:

- «برای سفارش ۵۰۰ هزار تومانی لینک پرداخت بساز» →
  `zarinpal_create_payment` with `amount_toman: 500000`.
- «پرداخت را با کد Authority=A000... و مبلغ ۵۰۰٬۰۰۰ تومان تأیید کن» →
  `zarinpal_verify_payment` with `confirm: true`.
- «این شبا معتبر است؟ IR...» → use `iran-data-formats`, not this skill.
- «چرا پرداخت من تأیید نشد؟» → check the code, then explain `-50` or the
  unknown-code rule.

## Reference files

| File                               | Load when                                                |
| ---------------------------------- | -------------------------------------------------------- |
| `references/zarinpal.md`           | Tool schemas, codes, env vars, sandbox, limits, setup    |
| `references/iran-payment-rails.md` | Shaparak/PSP, card-to-card, Sheba, statuses              |
| `references/security.md`           | Secret handling, phishing patterns, verification hygiene |

## Deterministic helpers

- `zarinpal_create_payment` — `amount_toman` (positive integer, max
  100,000,000), `description` (1–500 chars), optional `callback_url`, `mobile`,
  `email`, `order_id`.
- `zarinpal_verify_payment` — `authority`, exact `amount_toman`, optional masked
  `card_pan`, `confirm: true` (literal).
- `zarinpal_list_unverified` — optional `page`.
- `zarinpal_get_gateway_info` — no input.
- Sheba validation — `iran-data-formats` (sibling skill). If it is not
  installed, state that validation needs the ISO 13616 mod-97 check and do not
  guess.

If the Zarinpal server is missing, point the user at
`packages/mcp-zarinpal/README.md` for the install command and the required
env vars.

## Sources

- Zarinpal MCP README — repository, checked against official docs 2026-12-13
- Zarinpal v4 docs — https://docs.zarinpal.com/paymentGateway/ (not reachable
  in this session; endpoint shapes matched by the repo authors)
- Full ledger: `sources.md`
