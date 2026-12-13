# سامانه مودیان — the taxpayers system

The taxpayers system (سامانه مودیان) is the e-invoicing infrastructure created by
the 1398 law on store terminals and the taxpayers system. Taxpayers in scope
issue electronic invoices through approved software, submit them to the system,
and keep the confirmation. Implementation is phased by taxpayer category and
turnover, so always check whether a specific business is in the current phase.

## What the system is not

- It is not a replacement for the annual income tax return.
- It is not a place to hide sales; the point is matching buyer and seller data.
- It is not optional once the taxpayer is in scope.

## Registration outline

1. Obtain the legal identifiers: شناسه ملی and کد اقتصادی / شماره اقتصادی.
2. Register in the system and open the taxpayer's کارپوشه.
3. Obtain the unique tax memory ID (شناسهٔ یکتای حافظهٔ مالیاتی) for the device
   or software used to issue invoices.
4. Choose approved invoicing software or a service provider (شرکت معتمد).
5. Configure the goods/service codes, VAT rate, and invoice series.
6. Issue a test invoice and confirm it is accepted.
7. Train whoever issues invoices; mistakes are visible to the tax authority.

## Invoice flow

```
sale or service delivered
  → invoice created in approved software
  → unique ID assigned
  → submitted to سامانه مودیان
  → accepted / rejected response
  → buyer sees it in their کارپوشه
  → seller records it and reconciles with the bank
```

## Common failures

| Failure                                 | Result                        | Fix                                    |
| --------------------------------------- | ----------------------------- | -------------------------------------- |
| Wrong شناسه ملی or کد اقتصادی           | Rejected or unmatched invoice | Copy from registration documents       |
| Missing goods/service code              | Rejected                      | Maintain a code list for what you sell |
| Invoice issued after the quarter closes | Late submission risk          | Issue at delivery                      |
| Duplicate invoice number                | Rejected                      | Keep a single series and a void log    |
| Using another taxpayer's کارپوشه        | Serious violation             | Never share credentials                |
| Amount does not match the bank receipt  | Audit flag                    | Reconcile monthly                      |

## Checklist

- [ ] Registration is complete and the کارپوشه is accessible.
- [ ] Unique tax memory ID is configured.
- [ ] Software is on the approved list.
- [ ] Goods/service codes are mapped.
- [ ] Invoice series is defined for the year.
- [ ] Test invoice accepted.
- [ ] Monthly reconciliation with the bank is scheduled.
