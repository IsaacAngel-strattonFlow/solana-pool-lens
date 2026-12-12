const base58Address = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function number(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalize(bundle) {
  const solana = bundle.market?.find((coin) => coin.id === 'solana');
  if (!solana || !Array.isArray(bundle.pools?.data)) throw new Error('Invalid market data');
  const solChange = number(solana.price_change_percentage_24h);
  const included = new Map((bundle.pools.included ?? []).map((value) => [value.id, value.attributes]));
  const pools = bundle.pools.data.flatMap((entry) => {
    const attributes = entry.attributes;
    if (!base58Address.test(attributes?.address ?? '')) return [];
    const dexId = entry.relationships?.dex?.data?.id;
    const liquidity = number(attributes.reserve_in_usd);
    const volume = number(attributes.volume_usd?.h24);
    const change = number(attributes.price_change_percentage?.h24);
    return [{
      address: attributes.address,
      name: String(attributes.name ?? 'Unnamed pool'),
      dex: String(included.get(dexId)?.name ?? dexId ?? 'Unknown DEX'),
      liquidity,
      volume,
      change,
      relative: change === null || solChange === null ? null : change - solChange,
      turnover: liquidity > 0 && volume !== null ? volume / liquidity : null,
      buys: number(attributes.transactions?.h24?.buys),
      sells: number(attributes.transactions?.h24?.sells),
    }];
  });
  if (!pools.length) throw new Error('The feed returned no pools');
  return {
    price: number(solana.current_price),
    solChange,
    solUpdatedAt: solana.last_updated,
    retrievedAt: bundle.retrievedAt,
    pools,
  };
}

export function selectPools(pools, search, minimumLiquidity, sort) {
  const query = search.trim().toLowerCase();
  return pools
    .filter((pool) => (minimumLiquidity === 0 || pool.liquidity >= minimumLiquidity)
      && [pool.name, pool.dex, pool.address].some((value) => value.toLowerCase().includes(query)))
    .sort((first, second) => {
      const difference = (second[sort] ?? -Infinity) - (first[sort] ?? -Infinity);
      return difference || first.name.localeCompare(second.name);
    });
}

export function toCsv(pools) {
  const cell = (value) => {
    if (typeof value !== 'string') return String(value ?? '');
    const safe = /^[\s=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const header = ['pool', 'dex', 'address', 'liquidity_usd', 'volume_24h_usd', 'price_change_24h_percent', 'move_vs_sol_pp', 'volume_to_liquidity', 'buys_24h', 'sells_24h'];
  const rows = pools.map((pool) => [
    pool.name, pool.dex, pool.address, pool.liquidity, pool.volume, pool.change, pool.relative, pool.turnover, pool.buys, pool.sells,
  ]);
  return [header, ...rows].map((values) => values.map(cell).join(',')).join('\r\n') + '\r\n';
}
