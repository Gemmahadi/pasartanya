# PasarTanya — Community Prediction Markets on Solana (devnet)

**Solana Perps & Prediction Markets Hackathon entry.** Built 8 Dec 2026, inside the
1–8 Dec build window. Submissions close 8 Dec 16:00 ET (9 Dec 04:00 WIB).

## What it is

PasarTanya ("Question Market") is a prediction-market product for Indonesian
communities — football, weather, esports, local events — priced by a real
**LMSR automated market maker** (the pm-AMM is the core of the product, not a
mock):

- Anyone creates a binary YES/NO market in Bahasa Indonesia and posts the
  creator subsidy `b·ln 2`, the LMSR's provable bound on market-maker loss.
- Prices are probabilities that always sum to 100%. Buying shares moves the
  price along the LMSR cost curve `C(q) = b·ln(Σ exp(qᵢ/b))`; selling returns
  points along the same curve (round-trips are lossless at equal state).
- A named resolver settles the market; winning shares pay 1 point each.
  Solvency is guaranteed by construction: points collected from traders plus
  the creator subsidy always cover the worst-case payout (tested).
- **Forecaster reputation via Brier score**: every resolved market scores each
  trader's revealed forecast (the price they moved the market to). This turns
  one-off betting into a public track record of who actually forecasts well —
  the wedge that makes communities come back weekly.
- **On-chain proof without trusting our server**: each market's state hash is
  anchored to Solana devnet through the Memo program, giving every trade batch
  a public timestamp. Points are devnet play-money only in this build — no
  real funds, no gambling mechanics.

## Why Solana

Markets need cheap, fast, public settlement proofs and sub-cent anchoring of
market state; Solana devnet Memo transactions cost fractions of a cent and
confirm in under a second, which is what makes per-trade public proofs viable
for a community product. The same engine ports to an Anchor program holding
the LMSR state in a PDA — the maths here is already written to be ported 1:1.

## Run it

```
node lmsr.test.mjs   # 13 engine tests: pricing, solvency, resolution, Brier
# open demo.html in a browser (loads lmsr.js)
```

## Files

- `lmsr.js` — dependency-free LMSR engine (create/trade/sell/resolve/Brier/hash)
- `lmsr.test.mjs` — test suite (13/13 passing)
- `demo.html` — playable demo UI (Bahasa Indonesia)

## Honest status

Hackathon-week build: engine + demo + tests are done and verified locally.
Not yet done: Anchor program port, hosted deployment, real-user traction
(judging weight acknowledged — the Brier leaderboard is the traction loop,
seeded markets for Timnas/weather are the launch wedge). No traction numbers
are claimed.
