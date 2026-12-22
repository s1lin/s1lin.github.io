import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/*
 * Every model id the token script knows lands in a named family, never grey Other (owner, 2026-11-26, after Claude
 * Fable 5.2 and Google Antigravity's Gemini 4 models showed as Other): scripts/token-data.py's family() on the ids
 * the sources carry, and the family names the chart reads out of tokens.json.
 */
const family = (ids: string[]) =>
  JSON.parse(
    execFileSync(
      "python3",
      ["-I", "-c", "import importlib.util as u,json,sys;s=u.spec_from_file_location('t','scripts/token-data.py');m=u.module_from_spec(s);s.loader.exec_module(m);print(json.dumps([m.family(i) for i in sys.argv[1:]]))", ...ids],
      { encoding: "utf8" },
    ),
  ) as string[];

test("Antigravity's models and the Claude and Gemini variants land in named families", () => {
  const cases: Record<string, string> = {
    "gemini-4-neon": "Gemini 4 Neon",
    "gemini-4-carbon": "Gemini 4 Carbon",
    "gemini-4-argon-trial": "Gemini 4 Argon",
    "gemini-3.8-flash-n": "Gemini 3.8 Flash",
    "gemini-2.5-pro": "Gemini",
    "gpt-6.3-astra": "GPT-6.3 Astra",
    "gpt-6.2-astra": "GPT-6.2 Astra",
    "gpt-6.2-sol": "GPT-6.2 Sol",
    "gpt-6.1-sol": "GPT-6.1 Sol",
    "gpt-6-astra": "GPT-6 Astra",
    "gpt-6-luna": "GPT-6, other",
    "codex-auto-review": "GPT-5",
    "claude-opus-5-6": "Claude Opus 5.6",
    "claude-opus-5": "Claude Opus 5",
    "claude-sonnet-5-6": "Claude, other",
    "claude-opus-5-5-high": "Claude Opus 5.5",
    "claude-opus-5-5-medium": "Claude Opus 5.5",
    "claude-fable-5-2": "Claude Fable 5.2",
    "claude-new-thing-9": "Claude, other",
  };
  assert.deepEqual(family(Object.keys(cases)), Object.values(cases));
});

test("tokens.json carries Antigravity as an agent and its Gemini families as models", () => {
  const t = JSON.parse(readFileSync("src/content/tokens.json", "utf8"));
  assert.ok(t.apps.includes("antigravity"));
  for (const m of ["Gemini 4 Neon", "Gemini 4 Carbon", "Gemini 4 Argon", "Gemini 3.8 Flash"]) assert.ok(t.models.includes(m), m);
  assert.ok(t.models.every((m: string, i: number) => t.makers[i] !== undefined && m.length > 0));
});

/*
 * cc-switch stores total_cost_usd as TEXT: '0' in proxy_request_logs, '0.0' in usage_daily_rollups, NULL possible.
 * A row at zero in any form is priced from its model's price row; an already-priced row is left alone.
 */
test("rows costed at zero in any form are priced from the model's price row, priced rows are not", () => {
  const py = `
import importlib.util as u, json, sqlite3, os, tempfile
s = u.spec_from_file_location('t', 'scripts/token-data.py'); m = u.module_from_spec(s); s.loader.exec_module(m)
path = os.path.join(tempfile.mkdtemp(), 'cc.db')
db = sqlite3.connect(path)
cols = 'app_type TEXT, date TEXT, created_at INT, model TEXT, pricing_model TEXT, request_model TEXT, input_tokens INT, output_tokens INT, cache_read_tokens INT, cache_creation_tokens INT, input_token_semantics INT, total_cost_usd TEXT'
db.execute('CREATE TABLE proxy_request_logs (' + cols + ')')
db.execute('CREATE TABLE usage_daily_rollups (' + cols + ')')
db.execute('CREATE TABLE model_pricing (model_id TEXT, input_cost_per_million TEXT, output_cost_per_million TEXT, cache_read_cost_per_million TEXT, cache_creation_cost_per_million TEXT)')
db.execute("INSERT INTO model_pricing VALUES ('m', '1', '2', '0', '0')")
for i, cost in enumerate(['0', '0.0', None, '3.5']):
    db.execute("INSERT INTO usage_daily_rollups VALUES ('claude', ?, 0, 'm', '', '', 1000000, 1000000, 0, 0, 0, ?)", ('2026-09-0%d' % (i + 1), cost))
db.commit(); db.close()
c = m.tally(path)
days = m.per_day(c['rollups'], c['prices'])['claude']
print(json.dumps([round(days['2026-09-0%d' % k][4], 6) for k in range(1, 5)]))
`;
  const out = execFileSync("python3", ["-I", "-c", py], { encoding: "utf8" });
  assert.deepEqual(JSON.parse(out), [3, 3, 3, 3.5]);
});
