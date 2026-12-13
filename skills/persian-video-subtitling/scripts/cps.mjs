#!/usr/bin/env node
// Subtitle reading-speed checker. Node 20 ESM, no dependencies.
// Usage:
//   node cps.mjs --seconds 4.2 --text "..."
//   cat subtitle.srt | node cps.mjs --seconds 4.2
//   node cps.mjs --self-test
// Exit codes: 0 within the profile limit, 1 over the limit, 2 invalid input.

const PROFILES = {
  adult: { cps: 20 },
  child: { cps: 17 },
  comfortable_fa: { cps: 16 },
};

function parseArgs(argv) {
  const out = { profile: "adult" };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === "--self-test") out.selfTest = true;
    else if (key === "--help") out.help = true;
    else if (["--seconds", "--text", "--profile"].includes(key)) {
      if (argv[i + 1] === undefined) throw new Error(`${key} needs a value`);
      out[key.slice(2)] = argv[i + 1];
      i += 1;
    } else throw new Error(`Unexpected argument: ${key}`);
  }
  return out;
}

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
  });
}

function analyze(text, seconds, profileName) {
  const profile = PROFILES[profileName];
  if (!profile)
    throw new Error(`Unknown profile: ${profileName}. Use ${Object.keys(PROFILES).join(", ")}.`);
  if (!Number.isFinite(seconds) || seconds <= 0)
    throw new Error("seconds must be a positive number");
  const normalized = text.replace(/\r/g, "").trim();
  const visible = normalized.replace(/\n/g, "");
  const chars = Array.from(visible).length;
  const charsNoSpaces = Array.from(visible.replace(/\s/gu, "")).length;
  const lines = normalized.split("\n").filter((line) => line.trim() !== "");
  const lineLengths = lines.map((line) => Array.from(line.trim()).length);
  const cps = chars / seconds;
  const cpsNoSpaces = charsNoSpaces / seconds;
  const maxLine = lineLengths.length === 0 ? 0 : Math.max(...lineLengths);
  const over = cps > profile.cps;
  return {
    profile: profileName,
    seconds,
    counts: {
      characters: chars,
      characters_without_spaces: charsNoSpaces,
      lines: lines.length,
      max_line_characters: maxLine,
    },
    reading_speed: {
      cps: Math.round(cps * 100) / 100,
      cps_without_spaces: Math.round(cpsNoSpaces * 100) / 100,
      limit: profile.cps,
      over_limit: over,
    },
    recommended_min_seconds: Math.round((chars / profile.cps) * 100) / 100,
    line_length_warnings: lineLengths
      .filter((length) => length > 42)
      .map((length) => `line of ${length} characters`),
    ok: !over && lineLengths.every((length) => length <= 42),
  };
}

function selfTest() {
  const a = analyze(`${"x".repeat(42)}\n${"x".repeat(42)}`, 4.2, "adult"); // exactly 20 CPS, two legal lines
  const b = analyze("x".repeat(85), 4.2, "adult"); // over
  const c = analyze("سلام\nدنیا", 2, "adult");
  const d = analyze("x".repeat(43), 5, "adult"); // line too long
  const checks = [
    [a.reading_speed.cps === 20 && a.ok, "84 chars in 4.2s is 20 CPS on two legal lines"],
    [!b.ok && b.reading_speed.over_limit, "85 chars in 4.2s is over limit"],
    [
      c.counts.lines === 2 && c.counts.characters === 8,
      "Persian two-line count excludes the line break",
    ],
    [!d.ok && d.line_length_warnings.length === 1, "line-length warning"],
  ];
  const failed = checks.filter(([ok]) => !ok).map(([, name]) => name);
  return { ok: failed.length === 0, checks: checks.length, failed };
}

try {
  const options = parseArgs(process.argv.slice(2));
  if (options.help || (!options.selfTest && (!options.seconds || !PROFILES[options.profile]))) {
    process.stdout.write(
      `Usage: node cps.mjs --seconds <n> --text "..." [--profile ${Object.keys(PROFILES).join("|")}]\n`,
    );
    process.exit(options.help ? 0 : 2);
  }
  if (options.selfTest) {
    const result = selfTest();
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exit(result.ok ? 0 : 1);
  }
  const text = options.text ?? (await readStdin());
  if (text.trim() === "") throw new Error("text is empty");
  const result = analyze(text, Number(options.seconds), options.profile);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exit(result.ok ? 0 : 1);
} catch (error) {
  process.stderr.write(`Error: ${error.message}\n`);
  process.exit(2);
}
