import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {atlasTools} from '../app/agent-tools.ts';
import {createTerminologySearchIndex, searchTerminology} from '../app/terminology.ts';

const atlas = JSON.parse(await readFile(new URL('../public/models/atlas.json', import.meta.url), 'utf8'));
const searchIndex = createTerminologySearchIndex(atlas.concepts);
const findAnatomy = atlasTools(atlas, () => {}).find(tool => tool.name === 'find_anatomy');
assert.ok(findAnatomy);

const acceptanceCases = [
  ['gan', 'FMA7197'],
  ['gân', 'FMA9721'],
  ['than trai', 'FMA7205'],
  ['heart', 'FMA7088'],
  ['FMA7088', 'FMA7088'],
];

for (const [query, expectedId] of acceptanceCases) {
  assert.equal(searchTerminology(searchIndex, query, 80)[0]?.id, expectedId, `UI ranking for ${query}`);
  assert.equal(findAnatomy.execute({query})[0]?.id, expectedId, `find_anatomy ranking for ${query}`);
}

assert.equal(searchTerminology(searchIndex, 'HEART', 80)[0]?.id, 'FMA7088', 'case-insensitive search');
assert.equal(searchTerminology(searchIndex, 'gân'.normalize('NFD'), 80)[0]?.id, 'FMA9721', 'composed Vietnamese input');
assert.deepEqual(searchTerminology(searchIndex, '', 80), [], 'empty search');
assert.deepEqual(searchTerminology(searchIndex, 'not-a-real-anatomy-query-20973', 80), [], 'unmatched search');
assert.equal(searchTerminology(searchIndex, 'gan', 80).length, 80, 'UI limit is applied after ranking');
assert.equal(findAnatomy.execute({query: 'gan'}).length, 30, 'WebMCP limit is preserved');
assert.equal(findAnatomy.execute({query: 'FMA7088'})[0]?.name, 'heart', 'WebMCP keeps English names');
assert.deepEqual(
  searchTerminology(searchIndex, 'gan', 80).map(concept => concept.id),
  searchTerminology(searchIndex, 'gan', 80).map(concept => concept.id),
  'equivalent matches are deterministic',
);

console.log('Search ranking acceptance, limits, empty queries, and determinism passed.');
