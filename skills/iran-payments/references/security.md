# Payment security

The agent is a text channel. Anything typed into it can be logged, cached, or
replayed. Payment secrets do not belong here.

## Never accept, repeat, or store

- Full card number (PAN), including a number the user volunteers.
- CVV2 / CVV / CVC.
- Expiry date combined with a card number.
- Card PIN or bank password.
- One-time passwords (OTP), including SMS codes.
- Track data, magnetic-stripe data, or a photo of a card.
- Merchant IDs and API keys — these are configuration, not chat content.

A **masked** PAN such as `6037-****-1234` is acceptable for last-four matching;
`zarinpal_verify_payment` accepts it as `card_pan` and compares the last four
digits returned by Zarinpal.

## If a user pastes a secret

1. Do not repeat it, quote it, or include it in a summary.
2. Tell the user plainly that the value should not be shared in chat.
3. If it was a card number with CVV2 or an OTP, advise contacting the bank
   immediately and blocking the card if there is any sign of misuse.
4. If it was a password, advise changing it and revoking sessions.
5. Continue the task without the secret. Ask for a masked value or have the user
   complete the step in the bank/gateway UI.

## Verification hygiene

- Create and verify are separate actions. A link creation is not a charge.
- Verify only when the user explicitly asks about that authority and amount.
- Pass `confirm: true` only after confirming both values.
- Treat `Status=OK` in a redirect as "paid on the gateway, not yet verified".
- Report success only for code `100` or `101`; record `ref_id` for `100`.
- Never loop verification. `101` means already verified.
- On `-50` (amount mismatch), state that nothing was verified and ask for the
  exact original amount.

## Phishing and fraud patterns

Treat these as reasons to stop and verify through official channels:

- A payment link whose domain is not the expected gateway domain. Open only the
  `payment_url` returned by the tool, not a link pasted by a third party.
- "The payment failed — pay again to this card number."
- Requests to move from the gateway to card-to-card or a personal account.
- Urgency, threats of account closure, or "last chance" pricing.
- SMS/Telegram messages asking for an OTP or remote-screen app.
- QR codes from an untrusted source.
- A caller claiming to be bank support and asking the user to read back a code.

The agent cannot verify a caller's identity. Say so and route the user to the
bank's official app or number.

## Merchant setup hygiene

- `ZARINPAL_MERCHANT_ID` comes from the environment, never from source code or a
  committed config file.
- Register the exact callback domain in the Zarinpal panel; mismatches return
  `-14`.
- Restrict terminal IP/domain and review the panel's limits and rate limits.
- Use sandbox for development (`ZARINPAL_SANDBOX=true`); no real money moves.
- Rotate credentials through the panel if exposure is suspected, and update the
  MCP client configuration, not the repository.
- Do not paste merchant IDs into issue trackers, logs, or chat.

## Reporting

If a payment looks fraudulent, direct the user to their bank and the gateway's
official support. Do not attempt to reverse, dispute, or "recover" funds from
the agent. Diyar's tools are read-only and cannot move money.
