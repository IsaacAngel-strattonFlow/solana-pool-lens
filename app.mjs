import {normalize, selectPools, toCsv} from './metrics.mjs';

const POOLS = 'https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?include=base_token,quote_token,dex';
const SOLANA = 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=solana&sparkline=false';
const $ = (id) => document.getElementById(id);
const canvas = $('scatter');
const context = canvas.getContext('2d');
const compactCurrency = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1});
const formatPrice = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 2});
const formatCount = new Intl.NumberFormat('en-US');
const formatDate = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'});

let model;
let filtered = [];
let selected;
let points = [];
let lastLiveAt = 0;

const currency = (value) => value === null ? '—' : compactCurrency.format(value);
const signed = (value, unit) => value === null ? '—' : (value > 0 ? '+' : '') + value.toFixed(1) + unit;
const turnover = (value) => value === null ? '—' : value.toFixed(2) + '×';
const tone = (value) => value > 0 ? 'positive' : value < 0 ? 'negative' : '';
const total = (key) => filtered.reduce((sum, pool) => sum + (pool[key] ?? 0), 0);

function showNumber(id, value, label, unit) {
  const item = $(id);
  item.textContent = label ?? signed(value, unit);
  item.className = tone(value);
}

async function json(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(9500)});
  if (!response.ok) throw new Error('Data unavailable (' + response.status + ')');
  return response.json();
}

function printStatus(message, retrievedAt) {
  const stamp = retrievedAt && Number.isFinite(Date.parse(retrievedAt)) ? formatDate.format(new Date(retrievedAt)) + ' UTC' : '';
  $('status').textContent = stamp ? message + ' · ' + stamp : message;
}

async function refresh() {
  if ($('refresh').disabled) return;
  if (Date.now() - lastLiveAt < 30_000) {
    printStatus('Recently refreshed. Try again in a few seconds.', model?.retrievedAt);
    return;
  }
  $('refresh').disabled = true;
  printStatus('Checking CoinGecko and Solana pool data…');
  try {
    const [pools, market] = await Promise.all([json(POOLS), json(SOLANA)]);
    model = normalize({pools, market, retrievedAt: new Date().toISOString()});
    lastLiveAt = Date.now();
    printStatus('Live feed · retrieved', model.retrievedAt);
  } catch {
    try {
      if (!model) model = normalize(await json('./snapshot.json'));
      printStatus('Live feed unavailable · saved snapshot', model.retrievedAt);
    } catch {
      printStatus('Pool and market data could not load. Refresh to retry.');
    }
  } finally {
    $('refresh').disabled = false;
    render();
  }
}

function render() {
  filtered = selectPools(model?.pools ?? [], $('query').value, Number($('threshold').value), $('sort').value);
  if (!filtered.some((pool) => pool.address === selected)) selected = filtered[0]?.address;
  $('sol-price').textContent = model && model.price !== null ? formatPrice.format(model.price) : '—';
  showNumber('sol-move', model?.solChange ?? null, model?.solChange == null ? '24-hour change' : signed(model.solChange, '%') + ' over 24h');
  $('pool-count').textContent = model ? filtered.length + ' of ' + model.pools.length + ' trending pools' : 'Across trending pools';
  $('liquidity').textContent = filtered.length ? currency(total('liquidity')) : '—';
  $('volume').textContent = filtered.length ? currency(total('volume')) : '—';
  $('activity-summary').textContent = filtered.length && total('liquidity') > 0 ? (total('volume') / total('liquidity')).toFixed(2) + '× combined turnover' : 'Across trending pools';
  $('pool-caption').textContent = model ? filtered.length + ' pools match your filters.' : 'Select a pool to inspect its market activity.';
  $('download').disabled = !filtered.length;
  renderTable();
  renderDetails();
  renderChart();
}

function renderDetails() {
  const pool = filtered.find((item) => item.address === selected);
  $('detail-name').textContent = pool?.name ?? '—';
  $('detail-dex').textContent = pool?.dex ?? 'Select a pool in the table';
  $('detail-liquidity').textContent = currency(pool?.liquidity ?? null);
  $('detail-volume').textContent = currency(pool?.volume ?? null);
  $('detail-turnover').textContent = turnover(pool?.turnover ?? null);
  showNumber('detail-change', pool?.change ?? null, null, '%');
  showNumber('detail-relative', pool?.relative ?? null, null, ' pp');
  const buys = pool?.buys;
  const sells = pool?.sells;
  const available = buys != null && sells != null;
  const trades = available ? buys + sells : 0;
  $('trade-label').textContent = available ? formatCount.format(buys) + ' buys · ' + formatCount.format(sells) + ' sells' : '—';
  const [up, down] = $('trade-balance').children;
  up.style.width = trades > 0 ? (100 * buys / trades) + '%' : '0';
  down.style.width = trades > 0 ? (100 * sells / trades) + '%' : '0';
  $('pool-link').href = 'https://www.geckoterminal.com/solana' + (pool ? '/pools/' + pool.address : '');
}

function choose(address, fromChart = false) {
  selected = address;
  for (const button of $('rows').querySelectorAll('button')) {
    const active = button.dataset.address === address;
    button.setAttribute('aria-pressed', String(active));
    button.closest('tr').classList.toggle('is-selected', active);
    if (active && fromChart) button.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'instant'});
  }
  renderDetails();
  renderChart();
  revealDetails();
}

function revealDetails() {
  if (!window.matchMedia('(max-width: 660px)').matches) return;
  const details = document.querySelector('.details');
  const {top, bottom} = details.getBoundingClientRect();
  if (top >= 0 && bottom <= window.innerHeight) return;
  details.scrollIntoView({
    block: 'start',
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
}

function renderTable() {
  const rows = $('rows');
  rows.replaceChildren();
  if (!filtered.length) {
    rows.insertRow().insertCell().textContent = model ? 'No pools match these filters.' : 'Pool data is unavailable.';
    rows.rows[0].cells[0].colSpan = 5;
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const pool of filtered) {
    const row = document.createElement('tr');
    row.classList.toggle('is-selected', pool.address === selected);
    const first = row.insertCell();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pool-button';
    button.dataset.address = pool.address;
    button.setAttribute('aria-pressed', String(pool.address === selected));
    button.append(pool.name);
    const label = document.createElement('small');
    label.textContent = pool.dex;
    button.append(label);
    button.addEventListener('click', () => choose(pool.address));
    first.append(button);
    row.insertCell().textContent = currency(pool.liquidity);
    row.insertCell().textContent = currency(pool.volume);
    const relative = row.insertCell();
    relative.textContent = signed(pool.relative, ' pp');
    relative.className = tone(pool.relative);
    row.insertCell().textContent = turnover(pool.turnover);
    fragment.append(row);
  }
  rows.append(fragment);
}

function axisLine(x1, y1, x2, y2, color) {
  context.beginPath();
  context.strokeStyle = color;
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.stroke();
}

function renderChart() {
  const {width, height} = canvas.getBoundingClientRect();
  if (!context || !width || !height) return;
  const pixelRatio = Math.min(devicePixelRatio, 2);
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  points = [];
  const visible = filtered.filter((pool) => pool.liquidity > 0 && pool.relative !== null);
  $('chart-message').hidden = visible.length > 0;
  if (!visible.length) {
    $('chart-message').textContent = model ? 'No matching pools have both liquidity and relative price data.' : 'Waiting for market data.';
    return;
  }
  const left = 61;
  const top = 16;
  const right = width - 17;
  const bottom = height - 25;
  const logs = visible.map((pool) => Math.log10(pool.liquidity));
  const xMin = Math.floor(Math.min(...logs));
  const xMax = Math.max(xMin + 1, Math.ceil(Math.max(...logs)));
  const changes = visible.map((pool) => pool.relative);
  const extent = Math.max(10, Math.max(...changes), Math.abs(Math.min(...changes)));
  const scaleY = (value) => Math.asinh(value / 10);
  const yMax = scaleY(extent) * 1.05;
  const ticks = [0];
  for (let tick = 10; tick <= extent; tick *= 10) ticks.push(-tick, tick);
  const x = (at) => left + (at - xMin) * (right - left) / (xMax - xMin);
  const y = (at) => top + (yMax - scaleY(at)) * (bottom - top) / (2 * yMax);
  context.font = '11px system-ui';
  context.fillStyle = '#aab5cf';
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  for (const tick of ticks) {
    axisLine(left, y(tick), right, y(tick), tick === 0 ? '#8a7fbb' : '#2c344c');
    context.fillText(signed(tick, ' pp').replace('.0 pp', ' pp'), left - 6, y(tick));
  }
  context.textAlign = 'center';
  context.textBaseline = 'top';
  const xStep = Math.max(1, Math.ceil((xMax - xMin) / 4));
  for (let tick = xMin; tick <= xMax; tick += xStep) {
    axisLine(x(tick), top, x(tick), bottom, '#2c344c');
    context.fillText(currency(10 ** tick), Math.min(right - 2, x(tick)), bottom + 7);
  }
  const maxVolume = Math.max(1, ...visible.map((pool) => pool.volume ?? 0));
  const ordered = [...visible.filter((pool) => pool.address !== selected), ...visible.filter((pool) => pool.address === selected)];
  for (const pool of ordered) {
    const point = {x: x(Math.log10(pool.liquidity)), y: y(pool.relative), radius: Math.sqrt((pool.volume ?? 0) / maxVolume) * 11 + 3, address: pool.address, name: pool.name};
    points.push(point);
    context.beginPath();
    context.arc(point.x, point.y, point.radius, 0, Math.PI * 2);
    context.fillStyle = pool.relative >= 0 ? '#70e8bfbd' : '#ff9aabbd';
    context.fill();
    if (pool.address === selected) {
      context.strokeStyle = '#f0f2ff';
      context.stroke();
    }
  }
}

function pointAt(event) {
  const bounds = canvas.getBoundingClientRect();
  return points.findLast((point) => Math.hypot(event.clientX - bounds.left - point.x, event.clientY - bounds.top - point.y) <= point.radius + 3);
}

$('query').addEventListener('input', render);
for (const id of ['threshold', 'sort']) $(id).addEventListener('change', render);
$('refresh').addEventListener('click', refresh);
canvas.addEventListener('click', (event) => {
  const hit = pointAt(event);
  if (hit) choose(hit.address, true);
});
canvas.addEventListener('pointermove', (event) => {
  const hit = pointAt(event);
  canvas.style.cursor = hit ? 'pointer' : 'default';
  canvas.title = hit?.name ?? '';
});
$('download').addEventListener('click', () => {
  const uri = URL.createObjectURL(new Blob([toCsv(filtered)], {type: 'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = uri;
  link.download = 'solana-pools.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(uri), 1000);
});
new ResizeObserver(renderChart).observe(canvas);
refresh();
