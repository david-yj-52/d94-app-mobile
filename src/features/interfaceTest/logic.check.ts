// 실행: node src/features/interfaceTest/logic.check.ts
import assert from 'node:assert/strict';
import { buildBody, createdIdOf, infraNote, type CallResult } from './logic.ts';

const form = { itemId: 'x', name: 'n', content: '', status: 'DONE' };
assert.deepEqual(buildBody('POST', form), { name: 'n', content: undefined, status: 'DONE' });
assert.deepEqual(buildBody('PATCH', { ...form, name: '' }), { status: 'DONE' });
assert.equal(buildBody('GET', form), undefined);
assert.equal(buildBody('DELETE', form), undefined);

assert.equal(infraNote(503), 'UMD local 미기동 또는 Redis 문제'.replace(/^/, '인프라: '));
assert.equal(infraNote(500), undefined);

const r = { responseBody: { data: { id: 'abc' } } } as CallResult;
assert.equal(createdIdOf(r), 'abc');
assert.equal(createdIdOf({ responseBody: { data: { id: 1 } } } as CallResult), undefined);
console.log('interfaceTest logic.check ok');
