export type DigitTarget = "persian" | "arabic" | "latin";

const ZERO_PERSIAN = 0x06f0;
const ZERO_ARABIC = 0x0660;
const ZERO_LATIN = 0x0030;

const ZERO_BY_TARGET: Record<DigitTarget, number> = {
  persian: ZERO_PERSIAN,
  arabic: ZERO_ARABIC,
  latin: ZERO_LATIN,
};

function digitValue(codePoint: number): number | undefined {
  if (codePoint >= ZERO_PERSIAN && codePoint <= ZERO_PERSIAN + 9) {
    return codePoint - ZERO_PERSIAN;
  }
  if (codePoint >= ZERO_ARABIC && codePoint <= ZERO_ARABIC + 9) {
    return codePoint - ZERO_ARABIC;
  }
  if (codePoint >= ZERO_LATIN && codePoint <= ZERO_LATIN + 9) {
    return codePoint - ZERO_LATIN;
  }
  return undefined;
}

/**
 * Convert every digit in a string to the requested digit set.
 * Persian (۰-۹), Arabic-Indic (٠-٩), and Latin (0-9) are supported.
 */
export function convertDigits(input: string, target: DigitTarget = "persian"): string {
  const zero = ZERO_BY_TARGET[target];
  let output = "";

  for (const character of input) {
    const codePoint = character.codePointAt(0);
    if (codePoint === undefined) {
      continue;
    }

    const value = digitValue(codePoint);
    output += value === undefined ? character : String.fromCodePoint(zero + value);
  }

  return output;
}

export const VERSION = "0.0.0";
