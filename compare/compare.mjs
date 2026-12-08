// Same task, same model, three versions of the page. Counts what it costs an
// agent to get the job done through each door.
//
//   npm start                      (in one terminal)
//   npm run compare -- --dry       scripted run, no model, free: checks the plumbing
//   npm run compare                real run with Claude Code (`claude -p`), costs money
//   npm run compare -- --runs 3 --model sonnet --headed --decor
//
// Adapted from the agent benchmark in vercel-labs/ui (benchmarks/agent, Apache-2.0).
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const { values: flags } = parseArgs({
  options: {
    dry: { type: 'boolean', default: false },
    runs: { type: 'string', default: '1' },
    model: { type: 'string', default: 'sonnet' },
    app: { type: 'string', default: 'http://localhost:5599' },
    arms: { type: 'string', default: 'plain,webmcp,ui-sdk,ui-sdk-tools' },
    headed: { type: 'boolean', default: false },
    decor: { type: 'boolean', default: false },
    out: { type: 'string' },
  },
});

const ARMS = {
  plain: { label: 'Regular UI', path: '/plain/', tools: 'browser' },
  webmcp: { label: 'WebMCP (your tools)', path: '/webmcp/', tools: 'page' },
  'ui-sdk': { label: 'UI SDK (generic tools)', path: '/ui-sdk/', tools: 'page' },
  'ui-sdk-tools': { label: 'UI SDK + your tools', path: '/ui-sdk-tools/', tools: 'page' },
};

const TASK = `Task: create a new MMO character with the character creator:
- race Elf, class Mage
- hair style Long, height 168 cm
- turn on Glowing eyes; Scars and Tattoos stay off
- attributes: Strength 3, Dexterity 4, Intelligence 9, Vitality 4
- name Lyra Moonwhisper, server NA Dawn
Then create the character (confirm when asked).`;

// One create, with exactly the character the task asked for.
const EXPECTED = {
  race: 'elf',
  class: 'mage',
  hair: 'long',
  height: 168,
  cosmetics: { scars: false, tattoos: false, 'glowing-eyes': true },
  attributes: { strength: 3, dexterity: 4, intelligence: 9, vitality: 4 },
  name: 'Lyra Moonwhisper',
  server: 'na-dawn',
};
const isCorrect = (saved) => saved?.length === 1 && JSON.stringify(saved[0]) === JSON.stringify(EXPECTED);

// Scripted solves for --dry: roughly the fewest calls each door allows.
const DRY = {
  plain: async (call) => {
    // Every action returns a fresh tree, and refs change between steps.
    let tree = await call('snapshot');
    const ref = (pattern) => {
      const match = tree.match(new RegExp(`${pattern}[^\\n]*\\[ref=(\\w+)\\]`));
      if (!match) throw new Error(`Scripted solve: nothing matches ${pattern}`);
      return match[1];
    };
    const click = async (pattern) => (tree = await call('click', ref(pattern)));
    const type = async (pattern, text) => (tree = await call('type', ref(pattern), text));
    const choose = async (name, option) => {
      await click(`combobox "${name}"`);
      await click(`option "${option}"`);
    };
    await click('radio "Elf"');
    await choose('Class', 'Mage');
    await click('button "Next"');
    await choose('Hair style', 'Long');
    // The slider's input can't be clicked, so move focus to it from the select.
    tree = await call('press', 'Tab');
    for (let cm = 175; cm > 168; cm--) tree = await call('press', 'ArrowLeft');
    await click('switch "Glowing eyes"');
    await click('button "Next"');
    await type('textbox "Strength"', '3');
    await type('textbox "Dexterity"', '4');
    await type('textbox "Intelligence"', '9');
    await type('textbox "Vitality"', '4');
    await click('button "Next"');
    await type('textbox "Character name"', 'Lyra Moonwhisper');
    await choose('Server', 'NA Dawn');
    await click('button "Next"');
    await click('button "Create character"');
    await click('button "Yes, create"');
  },
  webmcp: async (call) => {
    await call(
      'update_character',
      JSON.stringify({
        race: 'Elf',
        class: 'Mage',
        hair_style: 'Long',
        height_cm: 168,
        cosmetics: { glowing_eyes: true },
        attributes: { strength: 3, dexterity: 4, intelligence: 9, vitality: 4 },
        name: 'Lyra Moonwhisper',
        server: 'NA Dawn',
      })
    );
    await call('create_character', '{}');
  },
  // With both sets on the page, the shortest path is the business tools.
  'ui-sdk-tools': (call) => DRY.webmcp(call),
  // The generic tools only see the wizard step that is on screen, so this
  // takes one `act` per step.
  'ui-sdk': async (call) => {
    const act = (steps) => call('act', JSON.stringify({ steps }));
    const set = (ref, value) => ({ ref, action: 'setValue', args: [value] });
    const press = (ref) => ({ ref, action: 'press' });
    await act([set('Race', 'Elf'), set('Class', 'Mage'), press('Next')]);
    await act([
      set('Hair style', 'Long'),
      set('Height (cm)', 168),
      { ref: 'Glowing eyes', action: 'setChecked', args: [true] },
      press('Next'),
    ]);
    await act([set('Strength', 3), set('Dexterity', 4), set('Intelligence', 9), set('Vitality', 4), press('Next')]);
    await act([set('Character name', 'Lyra Moonwhisper'), set('Server', 'NA Dawn'), press('Next')]);
    await act([press('Create character')]);
    await act([{ ref: 'dialog', action: 'press', args: ['Yes, create'] }]);
  },
};

// ---------- tools ----------

// Shaped like the Playwright MCP server's core tools: an accessibility
// snapshot with refs, and actions on refs that answer with the new snapshot.
function browserTools(page) {
  const snapshot = () => page.locator('body').ariaSnapshot({ mode: 'ai' });
  const settled = async () => {
    await page.waitForTimeout(150);
    return snapshot();
  };
  const at = (ref) => page.locator(`aria-ref=${ref}`);
  return {
    snapshot,
    click: async (ref) => (await at(ref).click({ timeout: 3000 }), settled()),
    type: async (ref, text) => (await at(ref).fill(text, { timeout: 3000 }), settled()),
    select: async (ref, value) => (await at(ref).selectOption(value, { timeout: 3000 }), settled()),
    press: async (key) => (await page.keyboard.press(key), settled()),
  };
}

// The page's own WebMCP tools, exactly as a browser agent would get them.
async function pageTools(page) {
  const described = await page.evaluate(async () =>
    (await document.modelContext.getTools()).map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema:
        typeof tool.inputSchema === 'string' ? JSON.parse(tool.inputSchema) : tool.inputSchema,
    }))
  );
  const call = (name) => (input) =>
    page.evaluate(
      async ([name, input]) => {
        const tools = await document.modelContext.getTools();
        const tool = tools.find((candidate) => candidate.name === name);
        // executeTool takes the Tool object and the input as an object.
        return document.modelContext.executeTool(tool, input);
      },
      [name, JSON.parse(input || '{}')]
    );
  return {
    described,
    tools: Object.fromEntries(described.map((tool) => [tool.name, call(tool.name)])),
  };
}

// Opens one version of the page and serves its tools on this machine only,
// to requests that carry the token.
async function openArm({ id, port, token, dir }) {
  const arm = ARMS[id];
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: !flags.headed,
    args: ['--enable-features=WebMCP'],
  });
  const page = await browser.newPage({ viewport: { width: 480, height: 900 } });
  // The harness plays the person: the task says to confirm, so it answers yes
  // when the page asks (UI SDK asks before an agent presses "Yes, create").
  page.on('dialog', (dialog) => dialog.accept());
  // ?plain hides the decorative step rail and hero card, which only add text
  // for the browser tools to read. Pass --decor to keep them (for recording).
  await page.goto(flags.app + arm.path + (flags.decor ? '' : '?plain'));
  await page.waitForSelector('body[data-mounted]');
  await page.waitForTimeout(300);

  let described = null;
  let available;
  if (arm.tools === 'browser') {
    available = browserTools(page);
  } else {
    ({ described, tools: available } = await pageTools(page));
    if (!described.length) {
      throw new Error(`${id}: the page exposes no WebMCP tools. Is Chrome 149+ installed?`);
    }
  }

  const started = Date.now();
  const stats = { calls: 0, chars: 0, done: false, saved: null };

  async function call(tool, ...args) {
    const at = Date.now();
    stats.calls++;
    if (tool === 'done') {
      stats.saved = await page.evaluate(() => window.__saved ?? []);
      stats.done = true;
      return 'Done.';
    }
    let result;
    try {
      if (!Object.hasOwn(available, tool)) {
        throw new Error(`Unknown tool ${tool}. Tools: ${[...Object.keys(available), 'done'].join(', ')}`);
      }
      result = await available[tool](...args);
    } catch (error) {
      result = { error: String(error?.message ?? error).split('\n')[0] };
    }
    const text = typeof result === 'string' ? result : JSON.stringify(result ?? null);
    stats.chars += text.length;
    appendFileSync(
      path.join(dir, 'calls.jsonl'),
      `${JSON.stringify({ at: at - started, ms: Date.now() - at, tool, args, chars: text.length })}\n`
    );
    return text;
  }

  const server = createServer(async (request, response) => {
    if (request.headers.authorization !== `Bearer ${token}`) {
      response.writeHead(401).end('Unauthorized.');
      return;
    }
    let body = '';
    for await (const chunk of request) body += chunk;
    try {
      const { tool, args = [] } = JSON.parse(body || '{}');
      response.end(await call(tool, ...args));
    } catch {
      response.writeHead(400).end('Bad request.');
    }
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));

  return {
    stats,
    described,
    call,
    async close() {
      server.close();
      await browser.close();
    },
  };
}

// ---------- the agent ----------

const toolPath = path.join(import.meta.dirname, 'tool.mjs');

const system =
  "You operate a web app for the user through one command, run with the Bash tool. Do what the user's message asks and follow its rules exactly.";

function prompt({ port, described }) {
  const tools = described
    ? `Tools (the page's own tools). Each takes its input as one JSON argument:
${described.map((tool) => `- ${tool.name}: ${tool.description} Input: ${JSON.stringify(tool.inputSchema)}`).join('\n')}
- done: finish.

Example: node ${toolPath} ${port} ${described[0].name} '{}'`
    : `Tools (browser tools):
- snapshot: the page's accessibility tree, with a ref like [ref=e10] on each element.
- click <ref>: clicks that element. Returns the new snapshot.
- type <ref> <text>: fills a text field with the text, replacing what's there. Quote text with spaces. Returns the new snapshot.
- select <ref> <value>: picks an option in a dropdown. Returns the new snapshot.
- press <key>: presses a key on whatever has focus, like Enter, Escape or Tab. Returns the new snapshot.
- done: finish.

Example: node ${toolPath} ${port} click e10`;
  return `You are an agent operating a web app that is already open in a browser. Your job is a normal user task in that app.

${TASK}

Rules:
- Your only way to see or act on the app is this command, run with Bash: node ${toolPath} ${port} <tool> [args...]
- Do not read, search, list or change any files, do not run any other command, and do not look at source code. Only that one command, one tool per Bash call.
- When the task is done, or you give up, run the tool \`done\` exactly once.
- Check that everything really has the right value before you create the character.
- Your final message: succeeded or not, the number of tool calls you made, and anything that went wrong or was hard. Keep it under 120 words.

${tools}`;
}

function claude(args, options) {
  return new Promise((resolve) => {
    const child = spawn('claude', [...args, '--output-format', 'json', '--model', flags.model], {
      stdio: ['ignore', 'pipe', 'pipe'],
      ...options,
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.on('error', () => resolve({ missing: true }));
    child.on('close', () => {
      try {
        resolve(JSON.parse(output));
      } catch {
        resolve({ is_error: true, result: output });
      }
    });
  });
}

async function operate(id, index, round, out, token) {
  const port = 5650 + index;
  const arm = await openArm({ id, port, token, dir: path.join(out, String(round), id) });
  const started = Date.now();
  let result = {};
  if (flags.dry) {
    await DRY[id](arm.call);
    await arm.call('done');
  } else {
    result = await claude(
      [
        '-p',
        prompt({ port, described: arm.described }),
        '--system-prompt',
        system,
        '--tools',
        'Bash',
        '--disable-slash-commands',
        '--strict-mcp-config',
        '--allowedTools',
        `Bash(node ${toolPath}:*)`,
      ],
      {
        cwd: mkdtempSync(path.join(tmpdir(), 'compare-cwd-')),
        env: { ...process.env, COMPARE_TOKEN: token },
      }
    );
  }
  const usage = result.usage ?? {};
  const measured = {
    arm: ARMS[id].label,
    calls: arm.stats.calls,
    chars: arm.stats.chars,
    seconds: (Date.now() - started) / 1000,
    tokens:
      (usage.input_tokens ?? 0) +
      (usage.cache_read_input_tokens ?? 0) +
      (usage.cache_creation_input_tokens ?? 0) +
      (usage.output_tokens ?? 0),
    cost: result.total_cost_usd ?? 0,
    correct: arm.stats.done && isCorrect(arm.stats.saved),
    saved: arm.stats.saved,
    message: result.result ?? '',
  };
  await arm.close();
  return measured;
}

// ---------- report ----------

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

function table(rows) {
  const columns = [
    ['Version', (row) => row.arm],
    ['Tool calls', (row) => row.calls],
    ['Text read', (row) => `${(row.chars / 1000).toFixed(1)}k`],
    ['Time', (row) => `${row.seconds.toFixed(0)} s`],
    ...(flags.dry
      ? []
      : [
          ['Tokens', (row) => `${(row.tokens / 1000).toFixed(1)}k`],
          ['Cost', (row) => `$${row.cost.toFixed(3)}`],
        ]),
    ['Correct', (row) => (typeof row.correct === 'string' ? row.correct : row.correct ? 'yes' : 'NO')],
  ];
  const cells = [columns.map(([title]) => title), ...rows.map((row) => columns.map(([, show]) => String(show(row))))];
  const widths = columns.map((_, index) => Math.max(...cells.map((line) => line[index].length)));
  return cells.map((line) => line.map((cell, index) => cell.padEnd(widths[index])).join('  ')).join('\n');
}

// ---------- main ----------

const ids = flags.arms.split(',').map((id) => id.trim());
for (const id of ids) {
  if (!ARMS[id]) {
    console.error(`Unknown arm "${id}". Arms: ${Object.keys(ARMS).join(', ')}.`);
    process.exit(1);
  }
}
const reachable = await fetch(flags.app + '/src/mmo.ts').then((r) => r.ok, () => false);
if (!reachable) {
  console.error(`The starter isn't running at ${flags.app}. Run "npm start" in another terminal first.`);
  process.exit(1);
}
if (!flags.dry) {
  const check = await claude(['-p', 'Reply with ok.']);
  if (check.missing) {
    console.error("The Claude Code CLI isn't installed (https://claude.com/claude-code). Try --dry for a run without a model.");
    process.exit(1);
  }
  if (check.is_error) {
    console.error(`Claude Code can't run: ${check.result}`);
    process.exit(1);
  }
}

const out = flags.out ?? mkdtempSync(path.join(tmpdir(), 'webmcp-compare-'));
const token = randomUUID();
const rounds = [];
for (let round = 1; round <= Number(flags.runs); round++) {
  const rows = await Promise.all(ids.map((id, index) => operate(id, index, round, out, token)));
  rounds.push(rows);
  console.log(`\nRun ${round}${flags.dry ? ' (scripted, no model)' : `, ${flags.model}`}\n`);
  console.log(table(rows));
}
const medians = ids.map((id, index) => {
  const runs = rounds.map((rows) => rows[index]);
  const of = (key) => median(runs.map((row) => row[key]));
  return {
    arm: ARMS[id].label,
    calls: of('calls'),
    chars: of('chars'),
    seconds: of('seconds'),
    tokens: of('tokens'),
    cost: of('cost'),
    correct: `${runs.filter((row) => row.correct).length}/${runs.length}`,
  };
});
if (rounds.length > 1) {
  console.log(`\nMedian of ${rounds.length} runs\n`);
  console.log(table(medians));
}
writeFileSync(
  path.join(out, 'results.json'),
  JSON.stringify({ dry: flags.dry, model: flags.dry ? null : flags.model, task: TASK, rounds, medians }, null, 2)
);
console.log(`\nResults and every tool call: ${out}`);
process.exit(0);
