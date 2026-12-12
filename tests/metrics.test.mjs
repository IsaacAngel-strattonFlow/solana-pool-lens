import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalize, selectPools, toCsv} from '../metrics.mjs';

const snapshot = JSON.parse(readFileSync(new URL('../snapshot.json', import.meta.url), 'utf8'));
const model = normalize(snapshot);

const rank = (value) => value ?? -Infinity;

function assertSorted(pools, key) {
  for (let index = 1; index < pools.length; index += 1) {
    const previous = pools[index - 1];
    const current = pools[index];
    const order = rank(previous[key]) - rank(current[key]);
    assert.ok(order > 0 || (order === 0 && previous.name.localeCompare(current.name) <= 0),
      `${previous.name} should sort before ${current.name} by ${key}`);
  }
}

test('normalize anchors every pool to the SOL market move', () => {
  assert.ok(model.pools.length > 0);
  assert.equal(typeof model.price, 'number');
  assert.equal(typeof model.solChange, 'number');
  for (const pool of model.pools) {
    assert.match(pool.address, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
    assert.equal(typeof pool.name, 'string');
    assert.equal(typeof pool.dex, 'string');
    if (pool.change === null) {
      assert.equal(pool.relative, null);
    } else {
      assert.equal(pool.relative, pool.change - model.solChange);
    }
    if (pool.liquidity > 0 && pool.volume !== null) {
      assert.equal(pool.turnover, pool.volume / pool.liquidity);
    }
  }
});

test('minimum liquidity filter keeps only pools at or above each threshold', () => {
  let previousCount = Infinity;
  for (const minimum of [0, 10_000, 50_000, 100_000, 1_000_000]) {
    const filtered = selectPools(model.pools, '', minimum, 'volume');
    const expected = model.pools.filter((pool) => minimum === 0 || pool.liquidity >= minimum);
    assert.equal(filtered.length, expected.length, `threshold ${minimum}`);
    for (const pool of filtered) {
      if (minimum > 0) assert.ok(pool.liquidity >= minimum, `${pool.name} is below ${minimum}`);
    }
    assert.ok(filtered.length <= previousCount, `threshold ${minimum} should not add pools`);
    previousCount = filtered.length;
  }
});

test('search matches pair names, DEX names and pool addresses', () => {
  const pool = model.pools[0];
  for (const query of [pool.name.split(' / ')[0], pool.dex, pool.address]) {
    const filtered = selectPools(model.pools, query, 0, 'volume');
    assert.ok(filtered.some((candidate) => candidate.address === pool.address), `search ${query}`);
  }
  assert.equal(selectPools(model.pools, 'no-such-pool-in-the-snapshot', 0, 'volume').length, 0);
});

test('a filtered pool can be opened by its address', () => {
  const filtered = selectPools(model.pools, '', 10_000, 'turnover');
  const target = filtered[Math.floor(filtered.length / 2)];
  const opened = filtered.find((pool) => pool.address === target.address);
  assert.ok(opened);
  assert.equal(opened.name, target.name);
  assert.equal(opened.dex, target.dex);
  assert.equal(opened.address, target.address);
});

test('every sort order is applied to the filtered sample', () => {
  for (const key of ['volume', 'liquidity', 'relative', 'turnover']) {
    assertSorted(selectPools(model.pools, '', 0, key), key);
  }
});

test('CSV export quotes cells, escapes quotes and neutralizes formulas', () => {
  const pools = [
    {name: '=HYPERLINK("http://example.com")', dex: 'Pump"Swap', address: 'Abc', liquidity: 1, volume: 2, change: 3, relative: 4, turnover: 0.5, buys: 6, sells: 7},
    {name: '+SUM(A1)', dex: '@cmd', address: 'Def', liquidity: null, volume: null, change: null, relative: null, turnover: null, buys: null, sells: null},
  ];
  const lines = toCsv(pools).split('\r\n');
  assert.equal(lines.length, pools.length + 2);
  assert.equal(lines.at(-1), '');
  assert.equal(lines[0], '"pool","dex","address","liquidity_usd","volume_24h_usd","price_change_24h_percent","move_vs_sol_pp","volume_to_liquidity","buys_24h","sells_24h"');
  assert.ok(lines[1].startsWith('"\'=HYPERLINK(""http://example.com"")","Pump""Swap","Abc",1,2,3,4,0.5,6,7'));
  assert.ok(lines[2].startsWith('"\'+SUM(A1)","\'@cmd","Def",,,,,,,'));
});

test('CSV export includes every filtered pool with a trailing newline', () => {
  const filtered = selectPools(model.pools, '', 100_000, 'relative');
  const csv = toCsv(filtered);
  assert.ok(csv.endsWith('\r\n'));
  assert.equal(csv.split('\r\n').length, filtered.length + 2);
});
