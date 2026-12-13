# Persian UI copy

UI Persian is shorter and more direct than prose. Pick a pattern per component
type and apply it everywhere.

## Principles

1. Lead with the action or the object, not with politeness.
2. Use one term per concept across the product.
3. Keep the register at polite `شما`, usually with an imperative or a bare
   label. Do not switch to `تو`.
4. Persian strings run about 20–30% longer than English. Design for it; do not
   abbreviate to fit.
5. No English punctuation. Use `، ؛ ؟ «»` and Persian digits.
6. No exclamation marks in errors, warnings, or destructive actions.

## Buttons

- Verb-first, one to three words: `ذخیره`، `ادامه`، `ثبت سفارش`، `حذف حساب`.
- Imperative when the button is an instruction: `ذخیره کنید`. Choose one of the
  two styles per product, not both.
- Destructive actions name the object: `حذف سفارش`، not `حذف`.
- Cancel is `انصراف` or `لغو`; pick one and keep it.
- Avoid `ارسال نمایید` when `ارسال` is enough.

| Bad          | Good                                       |
| ------------ | ------------------------------------------ |
| کلیک کنید    | (remove; it is a web page, not a tutorial) |
| انجام بدهید  | انجام دهید / ثبت                           |
| حذف          | حذف سفارش                                  |
| ارسال نمایید | ارسال                                      |

## Labels and placeholders

- Label is a noun: `شمارهٔ موبایل`, `رمز عبور`, `ایمیل`.
- Placeholder shows an example, not a repetition of the label:
  `۰۹۱۲۱۲۳۴۵۶۷`, `name@example.com`.
- Required fields are marked once, not with `الزامی` on every field.
- Help text goes below the field, short and specific.

## Errors

Say three things: what failed, why if known, what to do next. Never blame the
user. Never use `خطا رخ داد` alone.

| Bad               | Good                                                              |
| ----------------- | ----------------------------------------------------------------- |
| خطا!              | ذخیره نشد. اتصال را بررسی کنید و دوباره تلاش کنید.                |
| ورودی نامعتبر است | شمارهٔ کارت را کامل وارد کنید.                                     |
| کاربر وجود ندارد  | حسابی با این شماره پیدا نشد. شماره را بررسی کنید یا ثبت‌نام کنید. |
| خطای شبکه         | اتصال به سرور برقرار نشد. چند لحظه بعد دوباره تلاش کنید.          |

- Add a short code for support only if the product already exposes one.
- Field-level errors sit next to the field and say how to fix it.
- Do not end an error with a question mark unless it is a real question.

## Empty states

Say what the area is for and what to do. One sentence plus one action.

| Bad                    | Good                                                |
| ---------------------- | --------------------------------------------------- |
| هیچ داده‌ای وجود ندارد | هنوز سفارشی ثبت نکرده‌اید. اولین سفارش را ثبت کنید. |
| خالی                   | فهرست شما خالی است. برای شروع، یک مورد اضافه کنید.  |

## Confirmations

Ask one question, state the consequence, and label both actions.

- `سفارش حذف شود؟ این کار قابل بازگشت نیست.` → `حذف سفارش` / `انصراف`
- Do not use `آیا مطمئن هستید؟` without naming what will happen.
- Destructive confirm button repeats the verb and object, not `بله`.

## Success and progress

- Success: short and specific. `تغییرات ذخیره شد.`
- Do not use `با موفقیت` on every message; one is enough.
- Progress: say what is happening, not just `لطفاً صبر کنید`.
  `در حال ارسال تصویر...`

## Numbers and dates

- Persian digits in UI: `۲۵۰٬۰۰۰ تومان`, `۱۴۰۴/۰۹/۲۲`.
- Keep Latin digits for codes, IDs, and technical values.
- Do not mix systems in one component.
- Dates: Jalali for Iranian users; do not silently show Gregorian.

## Length and truncation

- Button labels: one line, no ellipsis.
- Menu items: one line; if it truncates, shorten the term, do not rely on a
  tooltip.
- Error messages: two sentences maximum.
- Prefer a shorter word over an abbreviation users may not know.

## Mixed Persian and Latin

- Keep the Latin term on one line when possible; use a non-breaking space or
  `<bdi>` in HTML if it breaks.
- Do not insert ZWNJ around Latin words.
- Product names keep their official Latin spelling: `Digikala`, `Divar`.
- When a Latin term ends a sentence, the Persian full stop follows it.

## Consistency glossary

Pick one and record it in the product glossary:

| Concept       | Use          |
| ------------- | ------------ |
| Sign in       | ورود         |
| Sign up       | ثبت‌نام      |
| Password      | رمز عبور     |
| Mobile number | شمارهٔ موبایل |
| Email         | ایمیل        |
| Account       | حساب کاربری  |
| Order         | سفارش        |
| Cart          | سبد خرید     |
| Settings      | تنظیمات      |

## Checklist

1. Is every button an action or a clear label?
2. Does every error say what to do next?
3. Is the register consistent?
4. Are digits and punctuation Persian, with Latin only where justified?
5. Would the string still fit after translation length grows by 30%?
6. Is the same concept named the same way everywhere?

## Sources

- Editorial guidance in this file is judgment-based, informed by common Persian
  product-writing practice.
- CLDR, Persian (`fa`) number formats —
  https://github.com/unicode-org/cldr-json (retrieved 2026-12-13)
