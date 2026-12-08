// 실행: node src/features/ayaan/logic.check.ts
import assert from 'node:assert/strict';
import { canCleanWorkspace, cleanError, planStageLabel, remaining, toCreateBody, type AyaanPlan } from './logic.ts';

assert.equal(toCreateBody({ projectKey: '', issueKey: '', prompt: 'x', tool: '', policy: '' }), '프로젝트를 선택하세요.');
assert.deepEqual(toCreateBody({ projectKey: 'P', issueKey: '', prompt: ' do ', tool: 'CLAUDE', policy: '' }),
  { prompt: 'do', projectKey: 'P', tool: 'CLAUDE', source: 'WEB' });
assert.deepEqual(toCreateBody({ projectKey: 'P', issueKey: 'P-1', prompt: '', tool: '', policy: '' }), { issueKey: 'P-1', source: 'WEB' });
assert.equal(planStageLabel({ stage: 'RUNNING', done: 1, total: 3 } as AyaanPlan), '준비 › [실행 1/3] › 머지 › 배포 › 정리');
assert.equal(remaining('2026-01-01T01:30:00', Date.parse('2026-01-01T00:00:00Z')), '1시간 30분');
assert.equal(canCleanWorkspace('RUNNING'), false);
assert.equal(cleanError({ response: { status: 409, data: { message: 'has unpushed commits' } } }), 'push되지 않은 변경이 있어 정리하지 않았습니다.');
console.log('ayaan logic.check ok');
