// The MCP server door: the same job with no page at all. No browser needed.
// Any MCP client (Claude, ChatGPT plugins, Cursor, the Inspector) can call it.
//
// Compare with src/webmcp/tools.ts. A tool is still a name, a description, a
// schema and a function, and the rules come from the same file (src/mmo.ts).
// What changes is where it runs: here, as a separate process. It can't see a
// half-filled wizard in someone's tab, so there is no draft: one call creates
// a whole character.
//
// Node 22.18+ runs the TypeScript import below as it is.
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import {
  attribute,
  attributes,
  classes,
  cosmetics,
  hairStyles,
  height,
  initialCharacter,
  labelOf,
  pointBudget,
  problems,
  races,
  servers,
} from '../src/mmo.ts';

const labels = (list) => list.map((item) => item.label);
const valueOf = (list, label) => list.find((item) => item.label === label).value;
const cosmeticKey = (item) => item.value.replace(/-/g, '_');

// MCP tools return content blocks. isError tells the model the call failed.
const ok = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] });
const fail = (text) => ({ content: [{ type: 'text', text }], isError: true });

// In memory, for the demo. A real server would call your backend here.
const roster = [];

const describe = (character) => ({
  name: character.name,
  race: labelOf(races, character.race),
  class: labelOf(classes, character.class),
  hair_style: labelOf(hairStyles, character.hair),
  height_cm: character.height,
  cosmetics: Object.fromEntries(cosmetics.map((item) => [cosmeticKey(item), character.cosmetics[item.value]])),
  attributes: character.attributes,
  server: labelOf(servers, character.server),
});

// The SDK calls this once per connection.
function createServer() {
  const server = new McpServer({ name: 'character-creator', version: '1.0.0' });

  server.registerTool(
    'get_character_options',
    {
      title: 'Character options',
      description:
        'List every choice the character creator offers (races, classes, hair styles, servers, cosmetics) and its rules.',
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async () =>
      ok({
        races: labels(races),
        classes: labels(classes),
        hair_styles: labels(hairStyles),
        servers: labels(servers),
        cosmetics: cosmetics.map(cosmeticKey),
        height_cm: height,
        attributes: { names: attributes.map((item) => item.value), each: attribute, must_total: pointBudget },
        name: { min_length: 3 },
      })
  );

  const points = z.number().int().min(attribute.min).max(attribute.max);

  server.registerTool(
    'create_character',
    {
      title: 'Create character',
      description: `Create a character in one call. This can't be undone: race and class are permanent. The four attributes must add up to exactly ${pointBudget}.`,
      inputSchema: z.strictObject({
        name: z.string().min(3).max(24).describe('Character name, 3 to 24 characters.'),
        race: z.enum(labels(races)),
        class: z.enum(labels(classes)),
        server: z.enum(labels(servers)),
        hair_style: z.enum(labels(hairStyles)).default('Short'),
        height_cm: z.number().int().min(height.min).max(height.max).default(175),
        cosmetics: z
          .strictObject(Object.fromEntries(cosmetics.map((item) => [cosmeticKey(item), z.boolean().default(false)])))
          .default({})
          .describe('true turns a cosmetic on. Anything left out stays off.'),
        attributes: z
          .strictObject(Object.fromEntries(attributes.map((item) => [item.value, points])))
          .describe(`Points per attribute, ${attribute.min} to ${attribute.max} each, ${pointBudget} in total.`),
      }),
      // Not read-only, so a client asks the person first. Not destructive: it
      // only adds a character and never changes or removes one. Closed world:
      // it touches nothing outside this server.
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (input) => {
      const character = {
        ...initialCharacter(),
        race: valueOf(races, input.race),
        class: valueOf(classes, input.class),
        hair: valueOf(hairStyles, input.hair_style),
        height: input.height_cm,
        cosmetics: Object.fromEntries(cosmetics.map((item) => [item.value, input.cosmetics[cosmeticKey(item)] ?? false])),
        attributes: input.attributes,
        name: input.name.trim(),
        server: valueOf(servers, input.server),
      };
      // The same rules the wizard uses.
      const found = problems(character);
      if (found.length) {
        return fail(`Not created. ${found.join(' ')}`);
      }
      if (roster.some((other) => other.name === character.name && other.server === character.server)) {
        return fail(`Not created. "${character.name}" already exists on ${input.server}. Pick another name or server.`);
      }
      roster.push(character);
      return ok({ created: true, character: describe(character) });
    }
  );

  server.registerTool(
    'list_characters',
    {
      title: 'List characters',
      description: 'List the characters created so far.',
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async () => ok(roster.map(describe))
  );

  return server;
}

serveStdio(createServer);
// stdout carries the protocol, so logs go to stderr.
console.error('character-creator MCP server running on stdio');
