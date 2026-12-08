// 실행: node src/features/lifeMetric/logic.check.ts
import assert from 'node:assert/strict';
import { formatValue, insertRef, parseInput, refQueryAt, seriesOf, type MetricLog } from './logic.ts';

assert.equal(refQueryAt('a + @sle', 8), 'sle');
assert.equal(refQueryAt('a + b', 5), null);
assert.deepEqual(insertRef('a + @sl', 7, 'sleep'), { text: 'a + @sleep ', caret: 11 });
assert.equal(formatValue(null), '—');
assert.equal(formatValue(1234.567), '1,235');
assert.equal(formatValue(1.234), '1.23');
assert.equal(parseInput(' '), null);
assert.equal(parseInput('3.5'), 3.5);
assert.equal(parseInput('2026-01-02'), '2026-01-02');
const logs = [
  { id: 2, inputKey: 'w', value: 70, note: null, recordedAt: '2026-12-02T08:00:00' },
  { id: 9, inputKey: 'x', value: 1, note: null, recordedAt: '2026-12-02T08:00:00' },
  { id: 1, inputKey: 'w', value: 71, note: null, recordedAt: '2026-12-01T08:00:00' },
] as MetricLog[];
assert.deepEqual(seriesOf(logs, 'w'), [{ label: '2026-12-01', value: 71 }, { label: '2026-12-02', value: 70 }]);
console.log('lifeMetric logic.check ok');
