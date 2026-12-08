// d94-web types/study.ts + lib/study/segments.ts 복사, 모바일 뷰어 HTML(pageHtml) 추가 — 순수 로직, node 로 체크
// PDF 학습 뷰어(study) — d94-query StudyDtos 와 필드명이 같다. ID 는 모두 문자열(UUID).

export type DocumentStatus = "PARSING" | "READY" | "FAILED";

export interface StudyDocument {
    id: string;
    title: string;
    fileName: string;
    fileSize: number;
    pageCount: number | null;
    status: DocumentStatus;
    failReason: string | null;
    createdAt: string;
    /** 마지막 읽던 페이지 섹션·블록 (기기 간 이어 읽기) */
    lastSectionId: string | null;
    lastBlockKey: string | null;
}

export interface StudyPositionRequest {
    sectionId: string;
    blockKey: string | null;
}

export interface StartUploadResponse {
    uploadId: string;
    partSize: number;
    partCount: number;
}

export interface TocNode {
    id: string;
    title: string;
    level: number;
    pageSectionId: string;
    anchorBlockKey: string;
    children: TocNode[];
}

export type BlockType = "HEADING" | "PARAGRAPH" | "LIST_ITEM" | "TABLE" | "TABLE_CELL" | "FIGURE";

export interface PageCell {
    key: string;
    row: number;
    col: number;
    text: string;
}

export interface PageBlock {
    key: string;
    type: BlockType;
    level: number | null;
    text: string;
    page: number | null;
    cells: PageCell[] | null;
}

export interface TermHit {
    blockKey: string;
    start: number;
    end: number;
    termId: string;
}

export type TermScope = "GLOBAL" | "DOCUMENT";

export interface TermDef {
    term: string;
    definition: string;
    scope: TermScope;
}

export type AnnotationColor = "yellow" | "green" | "blue" | "pink";

export interface PageAnnotation {
    id: string;
    startBlockKey: string;
    startOffset: number;
    endBlockKey: string;
    endOffset: number;
    color: AnnotationColor;
    hasNote: boolean;
}

export interface SectionRef {
    id: string;
    title: string;
}

export interface StudyPage {
    section: SectionRef;
    prev: SectionRef | null;
    next: SectionRef | null;
    outline: { blockKey: string; title: string; level: number }[];
    blocks: PageBlock[];
    termHits: TermHit[];
    terms: Record<string, TermDef>;
    annotations: PageAnnotation[];
}

export type SyntaxRole = "SUBJECT" | "VERB" | "OBJECT" | "CLAUSE" | "PHRASE";
export interface SyntaxSpan { blockKey: string; start: number; end: number; role: SyntaxRole }
export interface SyntaxResponse { analyzerVersion: string; spans: SyntaxSpan[] }
export interface DictionarySense { definition: string; example: string | null }
export interface DictionaryEntry { headword: string; pos: string; senses: DictionarySense[] }
export interface DictionaryResponse { word: string; status: "FOUND" | "NOT_FOUND"; entries: DictionaryEntry[]; suggestions: string[] }
export interface DictionaryKeyStatus { registered: boolean; reference: string | null }

export interface StudyTerm {
    id: string;
    term: string;
    definition: string;
    documentId: string | null;
    scope: TermScope;
}

export interface TermRequest {
    term: string;
    definition: string;
    documentId?: string | null;
}

export interface NoteLocation {
    documentId: string;
    pageSectionId: string | null;
    blockKey: string;
}

export interface AnnotationListItem {
    id: string;
    documentId: string;
    documentTitle: string;
    sectionTitle: string;
    quote: string;
    note: string | null;
    color: AnnotationColor;
    createdAt: string;
    location: NoteLocation;
}

export interface CreateAnnotationRequest {
    documentId: string;
    startBlockKey: string;
    startOffset: number;
    endBlockKey: string;
    endOffset: number;
    color: AnnotationColor;
    note?: string;
}

export interface UpdateAnnotationRequest {
    color?: AnnotationColor;
    note?: string;
}

export interface PageResponse<T> { content: T[]; totalElements: number; totalPages: number; number: number; size: number }


export interface Segment {
    start: number;
    end: number;
    text: string;
    termId: string | null;
    annotationIds: string[];
    color: AnnotationColor | null;
    roles: SyntaxRole[];
    opens: SyntaxRole[];
    closes: SyntaxRole[];
}

/** 마킹이 이 블록에서 차지하는 구간. 여러 블록에 걸치면 시작 블록 [start, len), 중간 전체, 끝 블록 [0, end) */
function rangeInBlock(a: PageAnnotation, blockKey: string, len: number, order: Map<string, number>): [number, number] | null {
    const me = order.get(blockKey);
    const s = order.get(a.startBlockKey);
    const e = order.get(a.endBlockKey);
    if (me === undefined || s === undefined || e === undefined || me < s || me > e) return null;
    return [me === s ? a.startOffset : 0, me === e ? a.endOffset : len];
}

/** 블록 텍스트를 단어 hit · 마킹 경계로 빈틈없이 자른다. 마킹이 겹치면 나중 마킹 색. */
export function buildSegments(
    text: string,
    blockKey: string,
    hits: TermHit[],
    annotations: PageAnnotation[],
    blockOrder: Map<string, number>,
    syntax: SyntaxSpan[] = [],
): Segment[] {
    const myHits = hits.filter((h) => h.blockKey === blockKey);
    const ranges = annotations
        .map((a) => ({a, r: rangeInBlock(a, blockKey, text.length, blockOrder)}))
        .filter((x): x is { a: PageAnnotation; r: [number, number] } => x.r !== null && x.r[0] < x.r[1]);

    const cuts = new Set<number>([0, text.length]);
    myHits.forEach((h) => cuts.add(h.start).add(h.end));
    ranges.forEach(({r}) => cuts.add(r[0]).add(r[1]));
    const mySyntax = syntax.filter((s) => s.blockKey === blockKey && s.start < text.length && s.end > 0);
    mySyntax.forEach((s) => cuts.add(Math.max(0, s.start)).add(Math.min(text.length, s.end)));
    const points = [...cuts].filter((p) => p >= 0 && p <= text.length).sort((x, y) => x - y);

    const out: Segment[] = [];
    for (let i = 0; i < points.length - 1; i++) {
        const [start, end] = [points[i], points[i + 1]];
        const covering = ranges.filter(({r}) => r[0] <= start && end <= r[1]);
        const active = mySyntax.filter((s) => s.start <= start && end <= s.end);
        const boundaryRoles = ["CLAUSE", "PHRASE", "SUBJECT"] as const;
        out.push({
            start,
            end,
            text: text.slice(start, end),
            termId: myHits.find((h) => h.start <= start && end <= h.end)?.termId ?? null,
            annotationIds: covering.map(({a}) => a.id),
            color: covering.length ? covering[covering.length - 1].a.color : null,
            roles: [...new Set(active.map((s) => s.role))],
            opens: [...new Set(mySyntax.filter((s) => s.start === start && boundaryRoles.includes(s.role as typeof boundaryRoles[number])).map((s) => s.role))],
            closes: [...new Set(mySyntax.filter((s) => s.end === end && boundaryRoles.includes(s.role as typeof boundaryRoles[number])).map((s) => s.role))],
        });
    }
    return out.length ? out : [{start: 0, end: 0, text: "", termId: null, annotationIds: [], color: null, roles: [], opens: [], closes: []}];
}

export const ANNOTATION_COLORS: AnnotationColor[] = ['yellow', 'green', 'blue', 'pink'];
export const MARK_BG: Record<AnnotationColor, string> = { yellow: '#fef08a', green: '#bbf7d0', blue: '#bae6fd', pink: '#fbcfe8' };
export const ROLE_COLOR: Record<SyntaxRole, string> = { SUBJECT: '#2563eb', VERB: '#dc2626', OBJECT: '#16a34a', CLAUSE: '#7c3aed', PHRASE: '#d97706' };

/** complete 실패 메시지의 누락 조각 번호 (missing=2,5) */
export const missingParts = (message: string): number[] =>
    message.match(/missing=([\d,]+)/)?.[1].split(',').map(Number) ?? [];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * 페이지 블록 → WebView 본문 HTML. 모든 블록 요소는 data-block-key 를 가진다(선택 → 오프셋, 이어 읽기 위치).
 * 블록 안에는 본문 글자 외 텍스트 노드를 넣지 않는다(오프셋이 블록 텍스트 기준이어야 웹 마킹과 맞는다).
 */
export function pageHtml(page: StudyPage, syntax: SyntaxSpan[] = []): string {
    const order = new Map<string, number>();
    page.blocks.forEach((b, i) => {
        order.set(b.key, i * 1000);
        b.cells?.forEach((c, j) => order.set(c.key, i * 1000 + j + 1));
    });
    const rich = (text: string, key: string) =>
        buildSegments(text, key, page.termHits, page.annotations, order, syntax).map((s) => {
            const style: string[] = [];
            if (s.color) style.push(`background:${MARK_BG[s.color]}`);
            if (s.roles.length) style.push(`border-bottom:2px solid ${ROLE_COLOR[s.roles[s.roles.length - 1]]}`);
            const attrs = [
                s.termId && page.terms[s.termId] ? `class="term" data-term="${esc(s.termId)}"` : '',
                s.annotationIds.length ? `data-ann="${esc(s.annotationIds[s.annotationIds.length - 1])}"` : '',
                style.length ? `style="${style.join(';')}"` : '',
            ].filter(Boolean).join(' ');
            return attrs ? `<span ${attrs}>${esc(s.text)}</span>` : esc(s.text);
        }).join('');

    return page.blocks.map((b) => {
        const k = esc(b.key);
        switch (b.type) {
            case 'HEADING': {
                const h = Math.min(Math.max(b.level ?? 2, 1), 4);
                return `<h${h} data-block-key="${k}">${rich(b.text, b.key)}</h${h}>`;
            }
            case 'LIST_ITEM':
                return `<p class="li" data-block-key="${k}">${rich(b.text, b.key)}</p>`;
            case 'TABLE': {
                const rows = new Map<number, PageCell[]>();
                (b.cells ?? []).forEach((c) => rows.set(c.row, [...(rows.get(c.row) ?? []), c]));
                const body = [...rows.entries()].sort(([a], [z]) => a - z).map(([r, cells]) =>
                    `<tr>${cells.sort((a, z) => a.col - z.col).map((c) =>
                        `<${r === 0 ? 'th' : 'td'} data-block-key="${esc(c.key)}">${rich(c.text, c.key)}</${r === 0 ? 'th' : 'td'}>`).join('')}</tr>`).join('');
                return `<div class="table" id="${k}"><table data-block-key="${k}" data-block-type="TABLE">${body}</table></div>`;
            }
            case 'FIGURE':
                return `<p class="figure" data-block-key="${k}">${rich(b.text, b.key)}</p>`;
            default:
                return `<p data-block-key="${k}">${rich(b.text, b.key)}</p>`;
        }
    }).join('\n');
}
