#!/usr/bin/env node
// Persian social caption checker. Node 20 ESM, no dependencies.
// Usage:
//   node caption-check.mjs --platform instagram --text "..."
//   echo "..." | node caption-check.mjs --platform telegram_message
//   node caption-check.mjs --self-test
// Exit codes: 0 within limits, 1 over a limit, 2 invalid input.

const PLATFORMS = {
  instagram: { text_limit: 2200, hashtag_limit: 30, verified: "medium" },
  telegram_message: { text_limit: 4096, hashtag_limit: null, verified: "medium" },
  telegram_caption: { text_limit: 1024, hashtag_limit: null, verified: "medium" },
  aparat: { text_limit: null, hashtag_limit: null, verified: "unverified" },
};

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === "--self-test") out.selfTest = true;
    else if (key === "--help") out.help = true;
    else if (key === "--platform" || key === "--text") {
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

function analyze(text, platform) {
  const chars = Array.from(text).length;
  const hashtags = text.match(/#[\p{L}\p{N}_‌]+/gu) ?? [];
  const mentions = text.match(/@[\p{L}\p{N}_]+/gu) ?? [];
  const links = text.match(/https?:\/\/\S+/gu) ?? [];
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  const words = text.trim() === "" ? [] : text.trim().split(/\s+/u);
  const limits = PLATFORMS[platform];
  const violations = [];
  if (limits.text_limit !== null && chars > limits.text_limit) {
    violations.push(`text is ${chars} characters; ${platform} limit is ${limits.text_limit}`);
  }
  if (limits.hashtag_limit !== null && hashtags.length > limits.hashtag_limit) {
    violations.push(`${hashtags.length} hashtags; ${platform} limit is ${limits.hashtag_limit}`);
  }
  return {
    platform,
    limits,
    counts: {
      characters: chars,
      characters_without_spaces: Array.from(text.replace(/\s/gu, "")).length,
      words: words.length,
      lines: lines.length,
      hashtags: hashtags.length,
      mentions: mentions.length,
      links: links.length,
    },
    hashtags,
    violations,
    ok: violations.length === 0,
  };
}

function selfTest() {
  const a = analyze("سلام دنیا #تست", "instagram");
  const b = analyze("x".repeat(2201), "instagram");
  const c = analyze("#یک #دو #سه", "instagram");
  const checks = [
    [a.counts.characters === 14, "Persian code-point count"],
    [a.counts.hashtags === 1, "hashtag count"],
    [a.counts.words === 3, "word count"],
    [a.ok === true, "short caption passes"],
    [b.ok === false && b.violations.length === 1, "over-limit caption fails"],
    [c.counts.hashtags === 3, "multiple hashtags"],
  ];
  const failed = checks.filter(([ok]) => !ok).map(([, name]) => name);
  return { ok: failed.length === 0, checks: checks.length, failed };
}

try {
  const options = parseArgs(process.argv.slice(2));
  if (options.help || (!options.selfTest && !options.platform)) {
    process.stdout.write(
      `Usage: node caption-check.mjs --platform <${Object.keys(PLATFORMS).join("|")}> --text "..."\n`,
    );
    process.exit(options.help ? 0 : 2);
  }
  if (options.selfTest) {
    const result = selfTest();
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exit(result.ok ? 0 : 1);
  }
  if (!PLATFORMS[options.platform]) throw new Error(`Unknown platform: ${options.platform}`);
  const text = options.text ?? (await readStdin());
  if (text.trim() === "") throw new Error("text is empty");
  const result = analyze(text, options.platform);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exit(result.ok ? 0 : 1);
} catch (error) {
  process.stderr.write(`Error: ${error.message}\n`);
  process.exit(2);
}
