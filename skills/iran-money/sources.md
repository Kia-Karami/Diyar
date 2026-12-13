# Sources — iran-money

Network access was blocked in the build environment (WebSearch returned a 403
and WebFetch could not verify any domain). URLs are canonical but were **not
fetched on 2026-12-13**. The toman/rial relationship and parsing behavior were
verified locally by running the skill script.

| Claim                                                | Source                                | URL                | Retrieved            | Confidence                                                |
| ---------------------------------------------------- | ------------------------------------- | ------------------ | -------------------- | --------------------------------------------------------- |
| Official currency is the rial (IRR)                  | Central Bank of Iran                  | https://www.cbi.ir | No — network blocked | High; stable                                              |
| 1 toman = 10 rial                                    | Central Bank of Iran / common usage   | https://www.cbi.ir | No — network blocked | High; encoded and tested                                  |
| VAT rate is set by law and changes                   | Iranian Tax Administration; VAT law   | https://tax.gov.ir | No — network blocked | High that it is volatile; exact current rate NOT asserted |
| VAT may not apply to every good/service              | VAT law (قانون مالیات بر ارزش افزوده) | https://tax.gov.ir | No — network blocked | Medium-high; verify per category                          |
| Installment vocabulary (پیشپرداخت، اقساط، چک، سفته)  | Common Iranian commercial usage       | —                  | —                    | High; language reference                                  |
| Divar rental listings use ودیعه and اجاره separately | Divar listing structure               | https://divar.ir   | No — network blocked | High; consistent with the mcp-divar package               |
| Registered cheque (چک صیادی) uses Sayad              | Central Bank of Iran                  | https://www.cbi.ir | No — network blocked | Medium; process details change                            |

## Verification performed

- `node skills/iran-money/scripts/money.mjs --self-test` → `ok: true`.
- Parse vectors: `۲٬۵۰۰٬۰۰۰ تومان` → 2,500,000 toman; `۲۵٬۰۰۰٬۰۰۰ ریال` →
  2,500,000 toman; `۲.۵ میلیون تومان` → 2,500,000; `۱۲ هزار تومان` → 12,000;
  missing unit → warning.
- Format vectors: `۲٬۵۰۰٬۰۰۰ تومان`, `2,500,000 Toman`, `2,500,000 Rial`.
- VAT vector with explicit rate: 1,000,000 at 10% → 100,000 VAT, 1,100,000
  total. The script rejects a missing `--rate`.
