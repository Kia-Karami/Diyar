# Sources — iran-shopping

Authoring note: WebSearch and WebFetch were unavailable in this session on
2026-12-13 (HTTP 403 and domain-verification failures). Facts below come from
the repository's MCP documentation, which its authors verified live on
2026-12-13, plus stable practice. Volatile marketplace terms are marked low
confidence and must be re-checked before quoting them.

| Claim                                                            | Source                              | URL                                           | Retrieved   | Confidence                                  |
| ---------------------------------------------------------------- | ----------------------------------- | --------------------------------------------- | ----------- | ------------------------------------------- |
| Digikala tool names, inputs, price conversion, limits            | Digikala MCP README                 | repository: `packages/mcp-digikala/README.md` | 2026-12-13  | High (verified live by repo authors)        |
| Torob tool names, floor/range semantics, 490 challenge           | Torob MCP README                    | repository: `packages/mcp-torob/README.md`    | 2026-12-13  | High for search; medium for details payload |
| Divar tool names, sale/rent semantics, scrubbing                 | Divar MCP README                    | repository: `packages/mcp-divar/README.md`    | 2026-12-13  | High (verified live by repo authors)        |
| Digikala affiliate/همکاری در فروش terms, rates, cookie window    | Digikala site                       | https://www.digikala.com                      | not reached | Low — verify current program page           |
| Torob affiliate terms                                            | Torob site                          | https://torob.com                             | not reached | Low — verify current program page           |
| Divar safety and listing policy                                  | Divar site                          | https://divar.ir                              | not reached | Low — verify current safety page            |
| Return, shipping, and warranty policies                          | Marketplace product pages           | per product                                   | not reached | Low — product-specific; confirm at checkout |
| General fraud patterns (prepayment, urgency, off-platform links) | Common consumer-protection practice | —                                             | 2026-12-13  | Medium — advisory, not platform policy      |
| Project affiliate rule (disclose, rank-neutral)                  | Diyar project decisions             | repository memory / README                    | 2026-12-13  | High (project policy)                       |

## Gaps to close with live research

1. Digikala's affiliate program name, commission structure, attribution window,
   and whether deep links to product pages are permitted.
2. Torob's affiliate program status and terms.
3. Divar's current safety guidance and reporting flow, so the skill can point to
   the exact page instead of paraphrasing.
4. Current return windows and shipping rules for major categories on Digikala.
5. Whether any of the three platforms' terms restrict automated access or
   require attribution beyond the MCP servers' existing disclaimers.
