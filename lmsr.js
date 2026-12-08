// PasarTanya — LMSR prediction-market engine (pure JS, no dependencies).
// Binary markets priced by a Logarithmic Market Scoring Rule (LMSR) AMM:
//   cost C(q) = b * ln( exp(qYes/b) + exp(qNo/b) )
//   priceYes  = exp(qYes/b) / (exp(qYes/b) + exp(qNo/b))
// Buying x shares of an outcome costs C(q + x*e_i) - C(q); selling returns
// C(q) - C(q - x*e_i). Prices always sum to 1 and the market maker loss is
// bounded by b*ln(2), which is the subsidy the creator posts at creation.
// Points are devnet play-money only: this build never touches real funds.

'use strict';

function createMarket({ id, question, closesAt, resolver, liquidityB = 100, creator = 'anon' }) {
  if (!question || typeof question !== 'string') throw new Error('question required');
  if (!(liquidityB > 0)) throw new Error('liquidityB must be > 0');
  return {
    id: id || `mkt-${Date.now()}`,
    question,
    closesAt,
    resolver: resolver || creator,
    creator,
    b: liquidityB,
    q: { yes: 0, no: 0 },
    subsidy: liquidityB * Math.log(2), // max market-maker loss
    status: 'open', // open | closed | resolved
    outcome: null, // 'yes' | 'no'
    trades: [],
    positions: {}, // user -> {yes, no, spent}
  };
}

function cost(market, q = market.q) {
  const { b } = market;
  const m = Math.max(q.yes, q.no) / b; // stabilise exp
  return b * (m + Math.log(Math.exp(q.yes / b - m) + Math.exp(q.no / b - m)));
}

function prices(market) {
  const { b, q } = market;
  const m = Math.max(q.yes, q.no) / b;
  const ey = Math.exp(q.yes / b - m);
  const en = Math.exp(q.no / b - m);
  return { yes: ey / (ey + en), no: en / (ey + en) };
}

// Quote only — does not mutate.
function quote(market, side, shares) {
  if (side !== 'yes' && side !== 'no') throw new Error('side must be yes|no');
  if (!(shares > 0)) throw new Error('shares must be > 0');
  const before = cost(market);
  const q2 = { ...market.q, [side]: market.q[side] + shares };
  const after = cost(market, q2);
  const total = after - before;
  return { total, avgPrice: total / shares, priceAfter: prices({ ...market, q: q2 })[side] };
}

function trade(market, { user, side, shares, at = new Date().toISOString() }) {
  if (market.status !== 'open') throw new Error(`market is ${market.status}`);
  if (new Date(at) > new Date(market.closesAt)) throw new Error('market past close time');
  const { total, avgPrice } = quote(market, side, shares);
  market.q[side] += shares;
  const pos = (market.positions[user] ||= { yes: 0, no: 0, spent: 0 });
  pos[side] += shares;
  pos.spent += total;
  const t = { user, side, shares, total, avgPrice, at, priceAfter: prices(market)[side] };
  market.trades.push(t);
  return t;
}

function sell(market, { user, side, shares, at = new Date().toISOString() }) {
  if (market.status !== 'open') throw new Error(`market is ${market.status}`);
  const pos = market.positions[user];
  if (!pos || pos[side] < shares) throw new Error('insufficient shares to sell');
  const before = cost(market);
  const q2 = { ...market.q, [side]: market.q[side] - shares };
  const proceeds = before - cost(market, q2);
  market.q[side] -= shares;
  pos[side] -= shares;
  pos.spent -= proceeds;
  const t = { user, side, shares: -shares, total: -proceeds, avgPrice: proceeds / shares, at, priceAfter: prices(market)[side] };
  market.trades.push(t);
  return t;
}

function resolve(market, outcome, by) {
  if (market.status === 'resolved') throw new Error('already resolved');
  if (outcome !== 'yes' && outcome !== 'no') throw new Error('outcome must be yes|no');
  if (by && by !== market.resolver) throw new Error('only the resolver may resolve');
  market.status = 'resolved';
  market.outcome = outcome;
  const payouts = {};
  for (const [user, pos] of Object.entries(market.positions)) {
    payouts[user] = pos[outcome] * 1; // 1 point per winning share
  }
  return payouts;
}

// Brier score of a user's forecast record across resolved markets:
// lower is better (0 = perfect). The forecast credited to a buy is the
// market price AFTER the trade — the probability the trader was willing to
// move the market to — not the average fill price (a small contrarian buy
// at a cheap price would otherwise be credited with the crowd's forecast).
// This is PasarTanya's reputation layer.
function brierScore(markets, user) {
  let sum = 0, n = 0;
  for (const m of markets) {
    if (m.status !== 'resolved') continue;
    for (const t of m.trades) {
      if (t.user !== user || t.shares <= 0) continue;
      const pYes = t.side === 'yes' ? t.priceAfter : 1 - t.priceAfter;
      const actual = m.outcome === 'yes' ? 1 : 0;
      sum += (pYes - actual) ** 2;
      n++;
    }
  }
  return n ? { brier: sum / n, forecasts: n } : { brier: null, forecasts: 0 };
}

// Deterministic content hash (FNV-1a) of the market state, used as the
// payload anchored on Solana devnet via the Memo program so every trade
// batch leaves a public, timestamped proof without trusting our server.
function stateHash(market) {
  const s = JSON.stringify([market.id, market.q, market.trades.length, market.status, market.outcome]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return ('0000000' + (h >>> 0).toString(16)).slice(-8);
}

const api = { createMarket, cost, prices, quote, trade, sell, resolve, brierScore, stateHash };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.PasarTanya = api;
