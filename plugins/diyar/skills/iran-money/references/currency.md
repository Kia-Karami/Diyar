# Toman, rial, VAT, installments, and listings

## The two units

| Unit  | Persian | Code | Relationship      | Where it appears                        |
| ----- | ------- | ---- | ----------------- | --------------------------------------- |
| Rial  | ریال    | IRR  | Official currency | Law, bank statements, some price tags   |
| Toman | تومان   | IRT  | 1 toman = 10 rial | Conversation, shops, listings, salaries |

There is no widely used currency symbol for either unit. Write the word:
`۲٬۵۰۰٬۰۰۰ تومان`, `25,000,000 Rial`.

### Conversion

- Rial → Toman: divide by 10.
- Toman → Rial: multiply by 10.

Examples:

| Toman         | Rial           |
| ------------- | -------------- |
| ۱٬۰۰۰         | ۱۰٬۰۰۰         |
| ۲۵۰٬۰۰۰       | ۲٬۵۰۰٬۰۰۰      |
| ۲٬۵۰۰٬۰۰۰     | ۲۵٬۰۰۰٬۰۰۰     |
| ۱٬۵۰۰٬۰۰۰٬۰۰۰ | ۱۵٬۰۰۰٬۰۰۰٬۰۰۰ |

Rial-to-toman conversion can yield a decimal when the rial amount is not a
multiple of 10: 25 rial = 2.5 toman. Keep the decimal or state the rounding.

## Presenting prices

- Persian prose: `۲٬۵۰۰٬۰۰۰ تومان`
- Persian with shorthand: `۲.۵ میلیون تومان`
- English: `2,500,000 Toman (IRT)`
- When the source is rial: `۲۵٬۰۰۰٬۰۰۰ ریال (۲٬۵۰۰٬۰۰۰ تومان)`

In formal documents, write the amount in figures and in words where the form
requires it. Shorthand (`میلیون`, `میلیارد`) is for speech and informal text.

## VAT (مالیات بر ارزش افزوده)

The VAT rate is set by law and revised through budget legislation. Recent
rates have been in the single digits to 10%, but **do not treat any number as
current without checking**. For any calculation:

1. Look up the rate for the transaction date at https://tax.gov.ir or in the
   applicable budget law.
2. Pass it explicitly: `node scripts/money.mjs vat 1000000 --rate 10`.
3. State the rate and its date in the answer.
4. Remember that not every good or service is taxable, and some have different
   treatment. Do not apply VAT universally without checking the category.

The script deliberately has no default rate. If `--rate` is missing it exits
with an error rather than guessing.

## Installments and credit

| Persian      | Meaning                                    |
| ------------ | ------------------------------------------ |
| پیشپرداخت    | Down payment                               |
| اقساط        | Installments                               |
| مبلغ هر قسط  | Amount per installment                     |
| تعداد اقساط  | Number of installments                     |
| فروش اقساطی  | Installment sale                           |
| سود / کارمزد | Profit / fee charged by the seller or bank |
| چک           | Cheque                                     |
| سفته         | Promissory note                            |
| ضامن         | Guarantor                                  |

Do not invent an interest rate or total repayment. If the terms are
`پیشپرداخت ۲۰٬۰۰۰٬۰۰۰ و ۱۲ قسط ۵٬۰۰۰٬۰۰۰`, report the down payment, the number
of installments, the per-installment amount, and the arithmetic total, and
state that fees or profit may be separate.

## Cheques

- A cheque (`چک`) is a written order to a bank. A promissory note (`سفته`) is a
  promise to pay.
- Registered/electronic cheques (`چک صیادی`) go through the Sayad system and
  have additional registration rules. Rules and terminology change; verify the
  current process before advising.
- A bounced cheque (`چک برگشتی`) has legal consequences. This skill is not
  legal advice; refer the user to a lawyer or the relevant authority.

## Marketplace semantics (Divar and similar)

- Sale listing: `قیمت` is the total price.
- Rental listing: `ودیعه` is the refundable deposit; `اجاره` is the monthly
  rent. They are separate numbers.
- `مشارکت` or `رهن و اجاره` arrangements vary; do not collapse them into a
  single monthly cost without explaining the terms.
- A price shown as `توافقی` (negotiable) has no number; do not invent one.

## Rounding

- Convert exactly, then round only for presentation.
- If you round, keep the exact value in parentheses or a note.
- Do not round rial-to-toman decimals to zero when the amount is small; 25
  rial is 2.5 toman, not 0.
