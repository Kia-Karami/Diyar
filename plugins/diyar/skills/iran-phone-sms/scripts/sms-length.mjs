#!/usr/bin/env node
/**
 * Estimate SMS encoding and segment count for a message.
 *
 * Usage:
 *   node sms-length.mjs "Your message"
 *   printf 'متن پیام' | node sms-length.mjs
 *   node sms-length.mjs --self-test
 *
 * Uses the GSM 03.38 basic and extension sets. Any character outside them
 * forces UCS-2. Output is JSON. Exit 0 on success, 2 on empty input, 1 on a
 * self-test failure.
 */

import { readFileSync } from "node:fs";

const GSM_BASIC = new Set([
  ..."@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà\f",
]);

const GSM_EXTENSION = new Set(["^", "{", "}", "\\", "[", "~", "]", "|", "€"]);

function analyze(text) {
  let gsm7 = true;
  let units = 0;

  for (const char of text) {
    if (GSM_BASIC.has(char)) {
      units += 1;
    } else if (GSM_EXTENSION.has(char)) {
      units += 2;
    } else {
      gsm7 = false;
      break;
    }
  }

  if (!gsm7) {
    units = text.length; // UTF-16 code units: emoji and other astral characters count as 2.
  }

  const singleLimit = gsm7 ? 160 : 70;
  const multipartLimit = gsm7 ? 153 : 67;
  const segments = units <= singleLimit ? 1 : Math.ceil(units / multipartLimit);
  const limitPerSegment = segments === 1 ? singleLimit : multipartLimit;
  const remaining = segments * limitPerSegment - units;

  return {
    encoding: gsm7 ? "GSM-7" : "UCS-2",
    units,
    segments,
    single_segment_limit: singleLimit,
    multipart_segment_limit: multipartLimit,
    remaining_in_last_segment: remaining,
    has_persian: /[؀-ۿ]/.test(text),
    has_zwnj: text.includes("‌"),
    provider_note:
      "Standard estimate. Kavenegar documents roughly 70 Persian and 140 Latin characters per segment; billing follows the provider's own segmentation.",
  };
}

function selfTest() {
  const cases = [
    ["hello", "GSM-7", 5, 1],
    ["سلام", "UCS-2", 4, 1],
    ["a".repeat(160), "GSM-7", 160, 1],
    ["a".repeat(161), "GSM-7", 161, 2],
    ["س".repeat(70), "UCS-2", 70, 1],
    ["س".repeat(71), "UCS-2", 71, 2],
    ["€", "GSM-7", 2, 1],
    ["😀", "UCS-2", 2, 1],
    ["می‌خواهم", "UCS-2", 8, 1],
  ];

  let failed = 0;
  for (const [text, encoding, units, segments] of cases) {
    const result = analyze(text);
    if (result.encoding !== encoding || result.units !== units || result.segments !== segments) {
      failed += 1;
      console.error(
        `FAIL ${JSON.stringify(text)}: ${JSON.stringify({ encoding: result.encoding, units: result.units, segments: result.segments })} (expected ${JSON.stringify({ encoding, units, segments })})`,
      );
    }
  }

  console.log(JSON.stringify({ passed: cases.length - failed, failed, total: cases.length }));
  process.exit(failed === 0 ? 0 : 1);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--self-test")) {
    selfTest();
    return;
  }

  const text = (args.length > 0 ? args.join(" ") : readFileSync(0, "utf8")).replace(/\r?\n$/, "");

  if (text.length === 0) {
    console.error("Usage: node sms-length.mjs <message> | --self-test");
    process.exit(2);
  }

  console.log(JSON.stringify(analyze(text), null, 2));
}

main();
