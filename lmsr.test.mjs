// PasarTanya LMSR engine tests — run: node lmsr.test.mjs
import { createRequire } from 'node:module';
const { createMarket, prices, quote, trade, sell, resolve, brierScore, stateHash } =
  createRequire(import.meta.url)('./lmsr.js');

let pass = 0, fail = 0;
const ok = (cond, name) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

const m = createMarket({ id: 't1', question: 'Apakah hujan di Bandung besok?', closesAt: '2099-01-01T00:00:00Z', resolver: 'adi', liquidityB: 100 });

// 1. Fresh market prices are 50/50 and sum to 1.
let p = prices(m);
ok(near(p.yes, 0.5) && near(p.yes + p.no, 1), 'fresh market 50/50, prices sum to 1');

// 2. Subsidy equals the bounded-loss b*ln(2).
ok(near(m.subsidy, 100 * Math.log(2)), 'subsidy = b*ln(2)');

// 3. Buying YES raises YES price; avg price is between start and end price.
const q1 = quote(m, 'yes', 50);
ok(q1.avgPrice > 0.5 && q1.avgPrice < q1.priceAfter, 'buy YES: avg price between start/end');

// 4. Trade mutates state and position accounting.
const t1 = trade(m, { user: 'ren', side: 'yes', shares: 50 });
ok(m.q.yes === 50 && near(m.positions.ren.spent, t1.total), 'trade updates q and spent');
ok(prices(m).yes > 0.62 && prices(m).yes < 0.63, 'price after 50 YES @ b=100 ≈ 0.622');

// 5. Buying then selling the same shares returns (nearly) the same points.
const before = m.positions.ren.spent;
const s1 = sell(m, { user: 'ren', side: 'yes', shares: 50 });
ok(near(before + s1.total, 0, 1e-9) && m.q.yes === 0, 'round-trip buy/sell is lossless at same state');

// 6. Selling more than held is rejected.
let threw = false; try { sell(m, { user: 'ren', side: 'yes', shares: 1 }); } catch { threw = true; }
ok(threw, 'oversell rejected');

// 7. Market-maker loss bound: total collected from traders + subsidy always
//    covers the worst-case payout (max shares of either side).
trade(m, { user: 'a', side: 'yes', shares: 300 });
trade(m, { user: 'b', side: 'no', shares: 120 });
const collected = m.positions.a.spent + m.positions.b.spent;
ok(collected + m.subsidy >= Math.max(m.q.yes, m.q.no) - 1e-9, 'solvency: collected + subsidy >= worst payout');

// 8. Resolution pays 1 point per winning share; only resolver may resolve.
let threw2 = false; try { resolve(m, 'yes', 'bukan-resolver'); } catch { threw2 = true; }
ok(threw2, 'non-resolver cannot resolve');
const payouts = resolve(m, 'yes', 'adi');
ok(payouts.a === 300 && payouts.b === 0, 'payouts: winner shares pay 1pt, loser 0');

// 9. Trading after resolution is rejected.
let threw3 = false; try { trade(m, { user: 'a', side: 'yes', shares: 1 }); } catch { threw3 = true; }
ok(threw3, 'trade after resolve rejected');

// 10. Brier score: a confident correct forecaster beats a confident wrong one.
const m2 = createMarket({ id: 't2', question: 'Timnas menang?', closesAt: '2099-01-01T00:00:00Z', resolver: 'adi', liquidityB: 50 });
trade(m2, { user: 'pintar', side: 'yes', shares: 80 });
trade(m2, { user: 'sotoy', side: 'no', shares: 80 });
resolve(m2, 'yes', 'adi');
ok(brierScore([m2], 'pintar').brier < brierScore([m2], 'sotoy').brier, 'Brier: correct forecaster scores better');

// 11. State hash changes after a trade (devnet anchor payload).
const h1 = stateHash(m2);
const m3 = createMarket({ id: 't3', question: 'x?', closesAt: '2099-01-01T00:00:00Z' });
const h2 = stateHash(m3); trade(m3, { user: 'u', side: 'no', shares: 5 });
ok(stateHash(m3) !== h2 && h1.length === 8, 'stateHash changes with trades');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
