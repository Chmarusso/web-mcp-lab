// Self-check: starts the server over stdio, calls every tool as a client would,
// and exits non-zero on any failure. Run with: npm run mcp:test
import { strict as assert } from 'node:assert';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const text = (result) => result.content.map((block) => block.text).join('');

const client = new Client({ name: 'character-self-check', version: '1.0.0' });
await client.connect(
  new StdioClientTransport({
    command: 'node',
    args: [path.join(import.meta.dirname, 'server.js')],
    env: getDefaultEnvironment(),
  })
);

const { tools } = await client.listTools();
assert.deepEqual(
  tools.map((tool) => tool.name).sort(),
  ['create_character', 'get_character_options', 'list_characters']
);

const options = JSON.parse(text(await client.callTool({ name: 'get_character_options', arguments: {} })));
assert.ok(options.races.includes('Elf'));
assert.equal(options.attributes.must_total, 20);

const lyra = {
  name: 'Lyra Moonwhisper',
  race: 'Elf',
  class: 'Mage',
  server: 'NA Dawn',
  hair_style: 'Long',
  height_cm: 168,
  cosmetics: { glowing_eyes: true },
  attributes: { strength: 3, dexterity: 4, intelligence: 9, vitality: 4 },
};
const created = await client.callTool({ name: 'create_character', arguments: lyra });
assert.ok(!created.isError, text(created));
assert.equal(JSON.parse(text(created)).character.cosmetics.scars, false);

const listed = JSON.parse(text(await client.callTool({ name: 'list_characters', arguments: {} })));
assert.equal(listed.length, 1);
assert.equal(listed[0].server, 'NA Dawn');

// The wizard's rule: points must add up to exactly 20. The error says how far off.
const overspent = await client.callTool({
  name: 'create_character',
  arguments: { ...lyra, name: 'Brom', attributes: { strength: 9, dexterity: 9, intelligence: 9, vitality: 9 } },
});
assert.equal(overspent.isError, true);
assert.match(text(overspent), /exactly 20/);

// The same name on the same server is refused.
const twice = await client.callTool({ name: 'create_character', arguments: lyra });
assert.equal(twice.isError, true);
assert.match(text(twice), /already exists/);

// An unknown race is rejected by the schema before the handler runs.
const invalid = await client.callTool({ name: 'create_character', arguments: { ...lyra, name: 'Zed', race: 'Gnome' } });
assert.equal(invalid.isError, true);

await client.close();
console.error('MCP self-check passed: 3 tools, 7 calls.');
