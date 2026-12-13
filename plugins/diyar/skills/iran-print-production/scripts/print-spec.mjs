#!/usr/bin/env node
// Print specification calculator. Node 20 ESM, no dependencies.
// Usage:
//   node print-spec.mjs --size A4 [--bleed 3] [--safe 5] [--dpi 300]
//   node print-spec.mjs --width 85 --height 48 [--unit mm] [--bleed 3] [--safe 5]
//   node print-spec.mjs --list
//   node print-spec.mjs --self-test
// All dimensions are millimetres unless --unit is cm or in.

const SIZES_MM = {
  A0: [841, 1189],
  A1: [594, 841],
  A2: [420, 594],
  A3: [297, 420],
  A4: [210, 297],
  A5: [148, 210],
  A6: [105, 148],
  business_card: [85, 48],
  business_card_rounded: [85, 55],
  square_card: [60, 60],
  flyer_a5: [148, 210],
  flyer_a4: [210, 297],
  brochure_trifold_a4: [99, 210],
  dl: [99, 210],
};

const UNIT_TO_MM = { mm: 1, cm: 10, in: 25.4 };

function parseArgs(argv) {
  const out = { bleed: 3, safe: 5, dpi: 300, unit: "mm" };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const next = argv[i + 1];
    if (key === "--list") out.list = true;
    else if (key === "--self-test") out.selfTest = true;
    else if (key === "--help") out.help = true;
    else if (key.startsWith("--")) {
      if (next === undefined || next.startsWith("--")) throw new Error(`${key} needs a value`);
      out[key.slice(2)] = next;
      i += 1;
    } else {
      throw new Error(`Unexpected argument: ${key}`);
    }
  }
  return out;
}

function num(value, name) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive number`);
  return n;
}

function round(value, places = 2) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function px(mm, dpi) {
  return Math.round((mm / 25.4) * dpi);
}

function spec({ width, height, bleed, safe, dpi }) {
  for (const [name, value] of Object.entries({ bleed, safe })) {
    if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be zero or greater`);
  }
  if (safe * 2 >= Math.min(width, height))
    throw new Error("safe margin is too large for this size");
  const artboard = { width: round(width + bleed * 2), height: round(height + bleed * 2) };
  const safeArea = { width: round(width - safe * 2), height: round(height - safe * 2) };
  return {
    unit: "mm",
    trim: { width: round(width), height: round(height) },
    bleed,
    safe,
    artboard,
    safe_area: safeArea,
    at_dpi: {
      dpi,
      trim_px: { width: px(width, dpi), height: px(height, dpi) },
      artboard_px: { width: px(artboard.width, dpi), height: px(artboard.height, dpi) },
    },
    inches: {
      trim: { width: round(width / 25.4, 3), height: round(height / 25.4, 3) },
      artboard: {
        width: round(artboard.width / 25.4, 3),
        height: round(artboard.height / 25.4, 3),
      },
    },
    centimeters: {
      trim: { width: round(width / 10, 3), height: round(height / 10, 3) },
      artboard: { width: round(artboard.width / 10, 3), height: round(artboard.height / 10, 3) },
    },
  };
}

function run(options) {
  if (options.help || (!options.size && !options.width && !options.list && !options.selfTest)) {
    return {
      usage: "node print-spec.mjs --size A4 | --width 85 --height 48 | --list | --self-test",
    };
  }
  if (options.list) return { sizes_mm: SIZES_MM };
  if (options.size) {
    const size = SIZES_MM[options.size];
    if (!size) throw new Error(`Unknown size: ${options.size}. Use --list to see options.`);
    return {
      name: options.size,
      ...spec({
        width: size[0],
        height: size[1],
        bleed: Number(options.bleed),
        safe: Number(options.safe),
        dpi: Number(options.dpi),
      }),
    };
  }
  const unit = UNIT_TO_MM[options.unit];
  if (!unit) throw new Error(`Unknown unit: ${options.unit}. Use mm, cm, or in.`);
  return spec({
    width: num(options.width, "width") * unit,
    height: num(options.height, "height") * unit,
    bleed: Number(options.bleed),
    safe: Number(options.safe),
    dpi: Number(options.dpi),
  });
}

function selfTest() {
  const a4 = spec({ width: 210, height: 297, bleed: 3, safe: 5, dpi: 300 });
  const checks = [
    [a4.trim.width === 210 && a4.trim.height === 297, "A4 trim"],
    [a4.artboard.width === 216 && a4.artboard.height === 303, "A4 artboard with 3mm bleed"],
    [a4.safe_area.width === 200 && a4.safe_area.height === 287, "A4 safe area with 5mm margin"],
    [a4.at_dpi.trim_px.width === 2480 && a4.at_dpi.trim_px.height === 3508, "A4 pixels at 300dpi"],
    [a4.inches.trim.width === 8.268 && a4.inches.trim.height === 11.693, "A4 inches"],
  ];
  const card = spec({ width: 85, height: 48, bleed: 3, safe: 5, dpi: 300 });
  checks.push([card.artboard.width === 91 && card.artboard.height === 54, "card artboard"]);
  const failed = checks.filter(([ok]) => !ok).map(([, name]) => name);
  return { ok: failed.length === 0, checks: checks.length, failed };
}

try {
  const options = parseArgs(process.argv.slice(2));
  const result = options.selfTest ? selfTest() : run(options);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exit(options.selfTest && !result.ok ? 1 : 0);
} catch (error) {
  process.stderr.write(`Error: ${error.message}\n`);
  process.exit(2);
}
