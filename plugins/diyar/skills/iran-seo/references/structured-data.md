# Structured data for Iranian commerce

Use JSON-LD. Mark up only what a user can see on the page. Validate with
Google's Rich Results Test and the Schema.org validator before shipping.

## Product and Offer

```json
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "لپ‌تاپ گیمینگ مدل X",
  "image": ["https://example.ir/images/laptop-x.jpg"],
  "description": "لپ‌تاپ گیمینگ با پردازنده ...",
  "sku": "LAP-X-001",
  "brand": { "@type": "Brand", "name": "برند" },
  "offers": {
    "@type": "Offer",
    "url": "https://example.ir/products/laptop-x",
    "priceCurrency": "IRR",
    "price": "150000000",
    "priceValidUntil": "2026-12-31",
    "availability": "https://schema.org/InStock",
    "itemCondition": "https://schema.org/NewCondition",
    "seller": { "@type": "Organization", "name": "نام فروشگاه" }
  }
}
```

Rules:

- `priceCurrency` must be an ISO 4217 code. Rial is `IRR`. Toman is not ISO; if
  the page shows Toman, convert to Rial in the markup and keep the display
  consistent.
- `price` is the current selling price, not the crossed-out anchor.
- `availability` must match the real stock state.
- `image` must be crawlable and match the product.
- `priceValidUntil` should be a real date, not a placeholder.
- Do not add `aggregateRating` unless real ratings are visible on the page.

## BreadcrumbList

```json
{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "خانه", "item": "https://example.ir/" },
    { "@type": "ListItem", "position": 2, "name": "لپ‌تاپ", "item": "https://example.ir/laptops" },
    { "@type": "ListItem", "position": 3, "name": "لپ‌تاپ گیمینگ مدل X" }
  ]
}
```

## Organization

```json
{
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": "نام فروشگاه",
  "url": "https://example.ir",
  "logo": "https://example.ir/assets/logo.png",
  "contactPoint": {
    "@type": "ContactPoint",
    "telephone": "+982112345678",
    "contactType": "customer service",
    "availableLanguage": ["fa"]
  },
  "sameAs": ["https://www.instagram.com/example"]
}
```

Use the same legal identity that appears on the site and in the e-namad profile.

## LocalBusiness

```json
{
  "@context": "https://schema.org",
  "@type": "Store",
  "name": "نام فروشگاه",
  "image": "https://example.ir/images/store.jpg",
  "telephone": "+982112345678",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "خیابان ...، پلاک ...",
    "addressLocality": "تهران",
    "addressRegion": "تهران",
    "postalCode": "1234567890",
    "addressCountry": "IR"
  },
  "url": "https://example.ir/contact",
  "openingHours": "Sa-Th 09:00-18:00"
}
```

Only use `LocalBusiness`/`Store` if there is a real physical location customers
can visit. Keep the address consistent with the contact page and the e-namad
profile.

## Article and FAQ

- `Article` for editorial content with `headline`, `author`, `datePublished`,
  `dateModified`, and `image`.
- `FAQPage` only when the questions and answers are visible on the page and the
  page is eligible for the feature.
- Do not mark up user-generated reviews as `Review` unless they are genuine and
  visible.

## Common mistakes

| Mistake                                | Consequence                                |
| -------------------------------------- | ------------------------------------------ |
| `priceCurrency: "IRT"` or `"TOMAN"`    | Invalid currency; the offer may be ignored |
| Marking a crossed-out price as `price` | Misleading structured data                 |
| Fake `aggregateRating`                 | Manual action risk                         |
| `availability: InStock` when sold out  | Broken promise; poor user experience       |
| Multiple conflicting `Product` blocks  | Ambiguous entity                           |
| Markup for content not on the page     | Spam signal                                |
| `image` blocked by robots.txt          | Ineligible rich result                     |

## Validation

1. Load the page as a logged-out user.
2. Run the Rich Results Test and the Schema.org validator.
3. Confirm the price, availability, and image match the page.
4. Re-check after price or stock changes; generate JSON-LD from the same source
   of truth as the UI.
5. Keep a test fixture per product type in CI.
