# Sources — iran-payments

Authoring note: WebSearch and WebFetch were unavailable in this session on
2026-12-13 (HTTP 403 and domain-verification failures). Facts below come from
the repository's Zarinpal MCP documentation, whose authors checked endpoint
shapes against the official docs on 2026-12-13, plus stable standards. Volatile
PSP terms are marked low confidence and must be re-checked before quoting them.

| Claim                                                          | Source                                    | URL                                                            | Retrieved                                            | Confidence                                 |
| -------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------ |
| Zarinpal tool names, schemas, codes 100/101/-50/-41/-14        | Zarinpal MCP README                       | repository: `packages/mcp-zarinpal/README.md`                  | 2026-12-13                                           | High for MCP behavior; medium for live API |
| v4 endpoints and amount-in-Rial rule                           | Zarinpal docs (as cited by the package)   | https://docs.zarinpal.com/paymentGateway/connectToGateway.html | 2026-12-13 (repo author); not reachable this session | Medium                                     |
| Merchant panel, callback-domain rule, sandbox behavior         | Zarinpal MCP README                       | repository: `packages/mcp-zarinpal/README.md`                  | 2026-12-13                                           | Medium-high                                |
| Unverified list capped at latest 100, no documented pagination | Zarinpal MCP README                       | repository                                                     | 2026-12-13                                           | High (documented gap)                      |
| Refunds, reversals, inquiry, subscriptions out of scope        | Zarinpal MCP README                       | repository                                                     | 2026-12-13                                           | High                                       |
| IBAN structure and mod-97 checksum                             | ISO 13616                                 | https://www.iso.org/standard/81090.html                        | not reached                                          | High (stable standard)                     |
| Shaparak as the national payment switch; PSP role              | Public knowledge of Iran's payment system | —                                                              | 2026-12-13                                           | Medium-high, no primary source fetched     |
| Card-to-card transfer behavior and irreversibility             | Common banking practice                   | —                                                              | 2026-12-13                                           | Medium-high, advisory                      |
| Settlement timing, refund windows, PSP fees                    | Merchant PSP agreement                    | —                                                              | not verified                                         | Low — do not state a number                |
| Payment statuses and redirect semantics                        | Zarinpal MCP README                       | repository                                                     | 2026-12-13                                           | High                                       |

## Gaps to close with live research

1. Zarinpal's exact authority lifetime, minimum amount, and refund process.
2. Shaparak/CBI current regulatory description and the official IBAN
   validation page, so the skill can cite a primary URL.
3. Whether Zarinpal exposes transaction inquiry or refunds in v4; currently
   treated as out of scope.
4. PSP settlement timing and fee schedules, which vary by merchant agreement.
5. Current official guidance on card-to-card fraud reporting, to replace the
   general practice notes with a citable source.
