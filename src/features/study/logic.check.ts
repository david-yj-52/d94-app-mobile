// 실행: node src/features/study/logic.check.ts
import assert from 'node:assert/strict';
import { missingParts, pageHtml, type StudyPage } from './logic.ts';

const page = {
  section: { id: 's1', title: 'S' }, prev: null, next: null, outline: [],
  blocks: [
    { key: 'b1', type: 'HEADING', level: 1, text: 'Intro', page: 1, cells: null },
    { key: 'b2', type: 'PARAGRAPH', level: null, text: 'The cat <sat>.', page: 1, cells: null },
  ],
  termHits: [{ blockKey: 'b2', start: 4, end: 7, termId: 't1' }],
  terms: { t1: { term: 'cat', definition: '고양이', scope: 'GLOBAL' } },
  annotations: [{ id: 'a1', startBlockKey: 'b1', startOffset: 2, endBlockKey: 'b2', endOffset: 3, color: 'yellow', hasNote: false }],
} as StudyPage;
const html = pageHtml(page);
assert.ok(html.startsWith('<h1 data-block-key="b1">In<span data-ann="a1" style="background:#fef08a">tro</span></h1>'), html);
assert.ok(html.includes('<span data-ann="a1" style="background:#fef08a">The</span> <span class="term" data-term="t1">cat</span> &lt;sat&gt;.'), html);
assert.deepEqual(missingParts('upload incomplete: missing=2,5'), [2, 5]);
assert.deepEqual(missingParts('other'), []);
console.log('study logic.check ok');
