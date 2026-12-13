# Iranian payments and SMS OTP

## Amount units: Rial vs Toman

- `Rial` (ریال, ISO `IRR`) is the official currency.
- `Toman` (تومان, `IRT` in many tools) is 10 Rial. Prices are commonly spoken
  and displayed in Toman.
- Pick one unit per boundary and write it in the field name:
  `amount_toman` or `amount_rial`. A bare `amount` is how the ×10 bug ships.
- Zarinpal v4 accepts `currency: "IRR"` or `"IRT"`. If omitted, confirm the
  default in the current docs before relying on it.
- The repository's `zarinpal_create_payment` takes `amount_toman` and returns
  both `amount_toman` and `amount_rial`; use that instead of manual conversion.

## Zarinpal v4 flow (verified 2026-12-13)

1. **Request** — `POST https://payment.zarinpal.com/pg/v4/payment/request.json`

   | Field          | Required | Notes                                       |
   | -------------- | -------- | ------------------------------------------- |
   | `merchant_id`  | yes      | 36-character merchant ID                    |
   | `amount`       | yes      | Integer in the chosen currency unit         |
   | `currency`     | no       | `IRR` or `IRT`                              |
   | `description`  | yes      | Transaction description                     |
   | `callback_url` | yes      | Must be on a domain registered in the panel |
   | `referrer_id`  | no       | Referral code                               |
   | `metadata`     | no       | `mobile`, `email`, `order_id`               |

2. **Redirect** — send the buyer to
   `https://payment.zarinpal.com/pg/StartPay/{authority}` using the `authority`
   returned by the request.
3. **Return** — Zarinpal redirects to `callback_url` with `Status=OK` or
   `Status=NOK` and the `Authority` query parameter.
4. **Verify** — `POST https://payment.zarinpal.com/pg/v4/payment/verify.json`
   with `merchant_id`, `authority`, and the exact `amount`. Verify even when
   `Status=OK`; the query string is user-controlled.
   - Code `101` means the transaction was already verified successfully. Treat
     it as success and make fulfillment idempotent.
   - Store the `ref_id` and the verified amount with the order.
5. **Sandbox** — use the sandbox host documented by Zarinpal
   (`sandbox.zarinpal.com`) and keep it out of production config.

Rules that prevent real losses:

- Reject any verified amount that differs from the stored order total.
- Do not fulfill on a timeout or a 5xx from verify. Mark pending, retry, and
  reconcile with the unverified/transaction inquiry endpoints.
- Keep `merchant_id` and callback URLs server-side. Never expose them in client
  code beyond the redirect.
- Never accept card numbers, CVV2, passwords, or OTPs in your own forms. The
  buyer enters those on the gateway's page.

## Other gateways

- **IDPay** — docs at `https://idpay.ir/web-service/v1.1/`; the page did not
  respond during this run. Verify the current request/verify flow and amount
  unit before integrating.
- **NextPay** — docs at `https://nextpay.org/nx/docs`; the page was reachable,
  but its current field names and amount unit were not extracted here. Verify
  before integrating.
- The pattern is the same everywhere: server-side create, redirect, server-side
  verify with the exact amount, idempotent fulfillment. Do not copy field names
  between gateways.

## Kavenegar OTP (verified 2026-12-13)

- Endpoint:
  `GET|POST https://api.kavenegar.com/v1/{API-KEY}/verify/lookup.json`
- Required: `receptor`, `token`, `template`.
- Optional: `token2`, `token3`, `token10`, `token20`, `type` (`sms` or voice),
  `tag`.
- `token` is placed into the approved template; it may contain Persian, English,
  and digits but no spaces (max 100 characters).
- The template must be defined and approved in the Kavenegar panel first.
- Costs are returned in Rial. A Persian SMS is UCS-2; plan for roughly 70
  characters per segment and verify current billing.
- The repository's `kavenegar_send_otp` wraps this call and requires
  `confirm: true` because it sends a real, paid message.

OTP security checklist:

- [ ] Generated on the server with a cryptographically secure random source.
- [ ] Stored hashed with an expiry (2–5 minutes is typical).
- [ ] Single use; invalidated on success and after N failed attempts.
- [ ] Rate-limited per phone number, per IP, and per session.
- [ ] Never logged, echoed in a response, or included in analytics.
- [ ] Comparison is constant-time.
- [ ] The SMS text names the service and does not leak whether the number exists.
- [ ] A resend cooldown and a daily cap exist.
- [ ] Templates are reviewed so a changed token cannot inject text.

## Test cases

- Toman/Rial conversion at the boundary, including 0 and the maximum.
- Verify with a wrong amount, a reused authority, and a `Status=NOK` return.
- Verify timeout: order stays pending; no fulfillment; retry succeeds.
- Duplicate callback: fulfillment happens once; the second returns success.
- OTP: expired, wrong, reused, too many attempts, and resend cooldown.
- Persian and Arabic-Indic digits in a phone input normalize before sending.
