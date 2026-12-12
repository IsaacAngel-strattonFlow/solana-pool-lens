# Pool Lens

Pool Lens helps a Solana researcher see whether a trending pool's price move is backed by trading activity and liquidity. Start on the map, compare the move with SOL, and raise the minimum-liquidity filter to see which moves still stand out. Select a pool to inspect its reserve, turnover and buy/sell trade counts, or export the filtered sample as CSV.

[Open the live dashboard](https://isaacangel-strattonflow.github.io/solana-pool-lens/) · [Watch the demo walkthrough](https://isaacangel-strattonflow.github.io/solana-pool-lens/demo.mp4)

## Run locally

Requires Python 3 and a browser. From the repository root, run:

```sh
python3 -m http.server 8127
```

Open [localhost:8127](http://localhost:8127). To use a different port, set `PORT` from `.env.example` in your shell and run `python3 -m http.server "${PORT:-8127}"`. There are no API keys or build dependencies. The same files run on GitHub Pages.

## Run tests

The data logic behind the liquidity filter, pool selection and CSV export is covered by Node's built-in test runner (Node 18 or newer). No install step is needed:

```sh
node --test tests/
```

## How CoinGecko API is used

Pool Lens reads CoinGecko API's public `/coins/markets` for SOL's USD quote and 24-hour price change. Every pool is compared with that market anchor in percentage points. The app displays the quote and credits [CoinGecko API](https://www.coingecko.com/en/api). The CoinGecko-operated [GeckoTerminal public API](https://api.geckoterminal.com/docs/index.html) provides liquidity, price changes, volume and trade counts.

The live feeds refresh at page load and on request. If either cannot be fetched, Pool Lens identifies its last successful snapshot or the dated bundled snapshot. The bundle was retrieved from both public APIs and its timestamp is presented in UTC.

## How Solana is used

The app reads the `solana` network's trending DEX pools directly from GeckoTerminal's on-chain API. It uses Solana pool accounts for selection and drill-down, with links to the underlying pool on GeckoTerminal. The dashboard is read-only and works without connecting a wallet.

## Screenshots

![Desktop liquidity map and market overview](desktop.png)

![Mobile layout and pool details](mobile.png)

## Interpretation

The trending feed is a sample of pools. The chart compares each base token's reported 24-hour move with SOL's and uses logarithmic liquidity on the horizontal axis. Turnover is 24-hour USD volume divided by current USD liquidity. A small pool can have high turnover from modest trading volume. Buy and sell counts measure transactions rather than trade size.

Built for the CoinGecko × Superteam Long Tail hackathon with OpenAI Codex assistance.
