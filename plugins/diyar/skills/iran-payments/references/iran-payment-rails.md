# Iranian payment rails

This file explains the landscape around Zarinpal. It is background, not a
substitute for the PSP's current terms. Confidence labels are explicit because
web sources were unreachable on 2026-12-13.

## The layers

1. **Shaparak (شاپرک)** — the national payment switch that connects banks, PSPs,
   and merchants. Stable fact; its exact regulatory description can change.
2. **PSPs (شرکت پرداخت الکترونیک)** — licensed payment service providers that
   issue merchant accounts and gateway credentials. Banks and independent PSPs
   operate them.
3. **Gateway aggregators** — services such as Zarinpal that wrap a PSP/gateway
   into a developer API and merchant panel.

A merchant's money ultimately settles through its PSP/bank, not through the
agent. The MCP server only talks to Zarinpal's v4 API.

## Card-to-card (کارت به کارت)

- A direct transfer between two bank cards, usually from a banking app or ATM.
- It is **irreversible** once confirmed. There is no buyer protection and no
  chargeback.
- Banks may show part of the recipient's name when you confirm the card, but
  this is not a guarantee of identity.
- Before instructing one: confirm the recipient's name, the amount, and the
  card's last four digits with the user. Keep the receipt.
- Never move a user from a gateway payment to card-to-card without flagging the
  loss of protection.

## Sheba / IBAN (شبا)

- Iran's IBAN is `IR` followed by 24 digits — 26 characters total. The first two
  digits after `IR` are the ISO 13616 check digits; the remaining 22 are the
  BBAN.
- Used for account-to-account transfers and payouts, not for card payments.
- Validation is a mod-97 check defined by ISO 13616. Do not do it in-head and do
  not reimplement it in this skill: use the `iran-data-formats` skill.
- A valid checksum only proves the string is well-formed. It does not prove the
  account exists, is open, or belongs to the claimed person.

## Payment statuses

| Status                   | Meaning                                                        | What to say                                            |
| ------------------------ | -------------------------------------------------------------- | ------------------------------------------------------ |
| Authority created        | Zarinpal accepted a payment request; nothing charged           | Show the link; "not paid yet"                          |
| Paid on gateway          | Buyer completed the gateway page; redirect carries `Status=OK` | "Redirect received; verification still required"       |
| Verified (`100`)         | Server-side verify succeeded                                   | "Payment verified"; record `ref_id`                    |
| Already verified (`101`) | This authority was verified before                             | "Already verified; not a second payment"               |
| Failed / cancelled       | `Status=NOK`, or verify returned a non-success code            | "Payment did not complete"; do not retry automatically |
| Refunded                 | Outside the MCP server                                         | "Handle through the merchant panel or PSP support"     |

## What the MCP does not do

- Refunds, partial refunds, and reversals.
- Chargebacks and disputes.
- Transaction inquiry beyond the unverified list.
- Saved cards, subscriptions, direct debit, or installment plans.
- Settlement reporting or bank reconciliation.

Do not describe these as available. If the user needs one, point to the
merchant panel or the PSP's official support channel.

## Amount and currency

- The Zarinpal v4 API works in **Rial (IRR)**; the MCP tool inputs are **Toman**.
- The server converts and returns both. Report the Toman figure the user asked
  in, and mention the Rial equivalent only when it prevents confusion.
- Maximum per payment through this server: 100,000,000 Toman.

## Confidence

- Shaparak's role, PSP licensing, and the card-to-card/Sheba descriptions are
  stable, widely documented facts. Confidence: medium-high.
- Settlement timing, refund rules, and fee schedules vary by PSP and were not
  verified. Confidence: low — check the merchant's PSP agreement.
- Zarinpal tool behavior comes from the repository README, checked against the
  official docs on 2026-12-13. Confidence: high for the MCP surface, medium for
  live API behavior because no live payment was made.
