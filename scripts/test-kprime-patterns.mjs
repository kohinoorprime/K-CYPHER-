import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { analyze } = require('../backend/kprime-patterns.js');

function candlesFromCloses(closes) {
  return closes.map((close, index) => {
    const open = index ? closes[index - 1] : close;
    return { open, high: Math.max(open, close) + 0.2, low: Math.min(open, close) - 0.2, close, volume: 1000 };
  });
}

const down = candlesFromCloses([110,108,106,104,102,100,98,96,94,95]);
down[9] = { open:94, high:95.2, low:91.5, close:95, volume:1000 };
const hammer = analyze({ candles: down });
assert.ok(hammer.patterns.some(item => item.id === 'hammer'));
assert.ok(hammer.patterns.find(item => item.id === 'hammer').status === 'FORMED');
assert.equal(hammer.patterns.find(item => item.id === 'hammer').confirmation,
  'A later bullish close is needed for follow-through.');

const engulf = candlesFromCloses([108,106,104,102,100,98,96,94]);
engulf[6] = { open:96, high:96.2, low:93.8, close:94, volume:1000 };
engulf[7] = { open:93.5, high:97.2, low:93.3, close:97, volume:1200 };
assert.ok(analyze({ candles: engulf }).patterns.some(item => item.id === 'bullish-engulfing'));

const star = candlesFromCloses([112,110,108,106,104,102,98,98.2,103]);
star[6] = { open:102, high:102.2, low:97.8, close:98, volume:1000 };
star[7] = { open:98.1, high:98.5, low:97.9, close:98.2, volume:800 };
star[8] = { open:98.1, high:103.2, low:98, close:103, volume:1300 };
assert.ok(analyze({ candles: star }).patterns.some(item => item.id === 'morning-star'));

const flat = Array.from({ length: 8 }, () =>
  ({ open:100, high:100, low:100, close:100, volume:0 }));
const flatResult = analyze({ candles: flat });
assert.equal(flatResult.patterns.length, 0, 'zero-range flat candles must not be mislabeled as dragonfly doji');

assert.equal(analyze({ candles: down.slice(0,2) }).status, 'DATA INSUFFICIENT');
assert.throws(() => analyze({ candles:[{open:10,high:9,low:8,close:9,volume:1}] }), RangeError);

const prefix = analyze({ candles: engulf.slice(0,7) });
assert.ok(!prefix.patterns.some(item => item.endIndex === 7),
  'a pattern requiring the latest candle must not be reported before that candle exists');

process.stdout.write('K-PRIME candlestick pattern tests passed.\n');
