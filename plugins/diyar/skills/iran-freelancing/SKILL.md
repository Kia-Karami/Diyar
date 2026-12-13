---
name: iran-freelancing
description: Work as a freelancer on Iranian platforms (Ponisha, Karlancer, Parscoders) and with direct clients. Use when writing proposals, setting rates, structuring milestones, communicating with clients, or handling platform fees and disputes.
---

# Iranian freelancing

Freelancing in Iran runs on a mix of local platforms (پونیشا، کارلنسر، پارس‌کدرز)
and direct clients found through Telegram, Instagram, and referrals. The failure
modes are consistent: vague scope, one lump-sum payment at the end, no written
agreement, and a price that silently absorbs the platform fee and tax. This
skill makes the commercial side explicit before work starts.

## When to use

- Writing or reviewing a proposal for an Iranian platform or a direct client.
- Setting an hourly or fixed price.
- Structuring milestones, deposits, and payment terms.
- Handling a scope change, delay, non-payment, or dispute.
- Explaining platform fees and who pays them.

Not for: tax filing (use `iran-invoicing-tax`), legal review of a contract (use
`iran-contracts`), or price presentation in general (use `iran-money`).

## Hard rules

1. **No price without scope.** Every number carries deliverables, revision
   count, timeline, and payment schedule.
2. **Separate your rate from platform commission.** State the percentage, who
   pays it, and the net you expect. Do not silently inflate the price.
3. **Milestones, not one payment at the end.** For direct clients, take an
   upfront deposit (market practice, not law) and tie later payments to
   delivered, accepted work. On platforms, use escrow.
4. **Written scope before work.** A chat message is evidence; a signed contract
   or an accepted platform proposal is stronger.
5. **State tax treatment.** Say whether the price includes VAT and who issues
   the invoice. See `iran-invoicing-tax`.
6. **Do not evade platform fees.** Taking payment off-platform to avoid
   commission can get the account banned and removes escrow protection.
7. **No secrets in proposals.** Never send card numbers, national ID scans, or
   passwords in public bids.
8. **Formal Persian in proposals.** Use «شما», complete sentences, and the
   client's own terms. Avoid slang and translationese.
9. **Price in Toman, say so.** Iranian quotes default to Toman. Write «تومان»
   explicitly and avoid the Rial/Toman ambiguity (see `iran-money`).
10. **Record everything.** Proposal, accepted scope, change orders, delivery
    messages, and payment receipts.

## Workflow

1. Read the brief and restate it in one paragraph. List what is missing.
2. Build a scope table: deliverable, acceptance criteria, revision count,
   deadline, owner.
3. Estimate hours per deliverable. Add a risk buffer when the brief is unclear.
4. Price: rate × hours, plus platform fee and tax reserve (see
   `references/pricing.md`). Use `scripts/quote.mjs` for the arithmetic.
5. Write the proposal with `references/proposal-template.md`.
6. On acceptance, confirm milestones and payment dates in writing.
7. Deliver milestone by milestone; get written acceptance before moving on.
8. Issue an invoice and keep the paper trail.
9. Ask for a review and permission to use the work in your portfolio.

## Examples

| Wrong                                 | Right                                                                                                                                                   | Why                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| «سلام، من می‌تونم. قیمت ۵ میلیون.»    | «سلام، وقت بخیر. پروژهٔ شما را خواندم: [خلاصه]. پیشنهاد من سه مرحله است: [مراحل]. خروجی‌ها: [فهرست]. زمان: [مدت]. قیمت: [مبلغ] تومان، [با/بدون] مالیات.» | A price with no scope cannot be compared or accepted safely. |
| «قیمت ۱۰ میلیون، کارمزد هم پای خودت.» | «مبلغ پروژه ۱۰٬۰۰۰٬۰۰۰ تومان است. کارمزد پونیشا [درصد] درصد است و از سهم من کسر می‌شود؛ خالص دریافتی من [مبلغ] تومان می‌شود.»                           | The client must see who pays the fee.                        |
| «هرچی خواستی تغییر بده.»              | «دو بازبینی در محدودهٔ پروژه گنجانده شده است. بازبینی بیشتر یا تغییر دامنه با نرخ ساعتی [نرخ] تومان محاسبه می‌شود.»                                      | Unlimited revisions destroy fixed-price margins.             |

## Reference files

| File                                 | Load when                                               |
| ------------------------------------ | ------------------------------------------------------- |
| `references/proposal-template.md`    | Writing a proposal in Persian                           |
| `references/pricing.md`              | Setting or defending a rate                             |
| `references/platforms.md`            | Choosing a platform or explaining fees                  |
| `references/client-communication.md` | Kickoff, delay, scope change, payment reminder, dispute |

## Deterministic helpers

- `scripts/quote.mjs` — given `amount` (pre-tax project amount),
  `platformFeePercent`, `vatPercent`, and `taxReservePercent`, prints base,
  fee, VAT, client total, and net to you. `--from-net` backs into a quote from
  a target net. `--self-test` runs known vectors. Exit 2 = invalid input.

## Sources

- Platform fee pages: ponisha.ir, karlancer.com, parscoders.com — verify current
  terms before quoting (not fetched at build time).
- Stable contract law: قانون مدنی, ماده ۱۰ (freedom of contract).
- Full ledger and confidence labels: `sources.md`.
