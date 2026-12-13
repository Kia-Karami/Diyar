# Iranian print sizes, paper, and finishing

## Standard sizes

| Product               | Persian name      | Trim size (mm)                   | Notes                                                              |
| --------------------- | ----------------- | -------------------------------- | ------------------------------------------------------------------ |
| Business card         | کارت ویزیت        | 85 × 48                          | The common rectangular card                                        |
| Rounded business card | کارت ویزیت دورگرد | 85 × 55                          | Rounded corners; actual cut may be closer to 60 × 60 with rounding |
| Square rounded card   | کارت مربعی دورگرد | 60 × 60                          | Confirm the die with the printer                                   |
| Flyer                 | تراکت             | 148 × 210 (A5) or 210 × 297 (A4) | A5 is the common hand-out size                                     |
| Poster                | پوستر             | A3, A2, A1, or custom            | Ask for the printer's template                                     |
| Brochure, tri-fold    | بروشور سهلت       | 99 × 210 final, from A4          | Confirm fold and panel widths                                      |
| Folder                | پوشه              | A4 or custom                     | Confirm pocket depth and glue area                                 |
| Postcard              | کارت پستال        | 105 × 148 (A6)                   | Bleed still applies                                                |

ISO 216 A-series: A4 210 × 297, A5 148 × 210, A6 105 × 148, A3 297 × 420, A2 420 × 594, A1 594 × 841, A0 841 × 1189 mm.

## Bleed and safe margins

- Add **3 mm bleed** on all four sides. Artboard = trim + 6 mm in each dimension.
- Keep text and logos **3–5 mm inside the trim**. Business cards commonly use 5 mm.
- Extend backgrounds, photos, and color fields into the bleed.
- Do not place critical content in the bleed; it is meant to be cut off.
- Crop marks go outside the bleed; the printer usually adds them.

Use `scripts/print-spec.mjs` to calculate the artboard and pixel dimensions.

## Color

| Element                | Setting                                                     |
| ---------------------- | ----------------------------------------------------------- |
| Small black text       | 100K only                                                   |
| Large solid black area | Rich black, for example C40 M30 Y30 K100; confirm ink limit |
| Images                 | CMYK, converted with the printer's profile if supplied      |
| Spot colors            | Name them exactly; PDF/X-1a supports CMYK plus spot         |
| Total ink coverage     | Ask the printer; commonly around 300–320%                   |

Do not send RGB to an offset printer unless the printer explicitly asks for it. Do not rely on the printer to convert color for free.

## Paper

| Persian trade name | English                   | Common weights              | Use                                      |
| ------------------ | ------------------------- | --------------------------- | ---------------------------------------- |
| گلاسه              | Coated gloss / art paper  | 135, 170, 200, 250, 300 gsm | Cards, flyers, brochures, catalogs       |
| تحریر              | Uncoated writing / offset | 80, 100, 120 gsm            | Letters, forms, simple flyers, notebooks |
| کرافت              | Kraft                     | 120–250 gsm                 | Natural, eco, packaging-style pieces     |
| مقوا               | Cardboard / board         | 250–350 gsm+                | Boxes, folders, stiff cards              |

**Confidence note:** the weight ranges above are common industry practice, not a fetched standard. Stock varies by print shop. Confirm the exact weight and availability before designing around it.

## Finishing

| Persian term     | Meaning                   | File/spec note                                      |
| ---------------- | ------------------------- | --------------------------------------------------- |
| سلفون مات / براق | Matte or gloss lamination | One or both sides; affects color and writeability   |
| یووی موضعی       | Spot UV                   | Supply a separate spot layer or mask                |
| طلاکوب           | Foil stamping             | Supply a vector foil area; usually a separate plate |
| برجسته / تورفتگی | Embossing / debossing     | Supply a vector die area                            |
| دایکات           | Die cutting               | Supply a die line on a separate layer               |
| تا               | Fold                      | Mark fold lines; confirm panel widths               |
| شماره            | Numbering                 | Ask whether numbering is inkjet or offset           |
| صحافی            | Binding                   | Saddle stitch, perfect bind, spiral; confirm creep  |

## Digital versus offset

|            | Digital                           | Offset                                           |
| ---------- | --------------------------------- | ------------------------------------------------ |
| Best for   | Short runs, proofs, variable data | Long runs, color-critical work, special finishes |
| Paper      | Limited stock                     | Wider choice                                     |
| Color      | Good, but device-dependent        | Stable across the run                            |
| Setup cost | Low                               | Higher; plates and make-ready                    |
| Finishing  | Often limited                     | Full range                                       |

Ask which process the quote uses. A digital quote and an offset quote are not comparable at the same quantity.
