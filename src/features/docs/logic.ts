// d94-web types/docs.ts + lib/docs/markdown.ts 복사, 모바일 렌더(noteHtml) 추가 — 순수 로직, node 로 체크
import { marked } from 'marked';

// Docs(Obsidian형 다중 vault) — d94-query DocsDtos 와 필드명이 같다. ID 는 문자열(UUID).

/** PRIVATE = 나만, TEAM = CIRA 프로젝트 멤버 공유 (projectId) */
export interface DocsVault {
    id: string;
    type: "PRIVATE" | "TEAM";
    name: string;
    projectId: string | null;
}

/** 목록 조회 범위: "ALL" = 통합 뷰(내 Private + 소속 Team), 아니면 vault id */
export type VaultScope = "ALL" | string;

export interface DocsKnowledgeResult { noteId: string; version: number; chunks: number }
export interface DocsKnowledgeHit { noteId: string; vaultId: string; title: string; content: string; chunkIndex: number; score: number }

export type NoteKind = "idea" | "doc" | "task" | "knowledge";
export type TaskStatus = "todo" | "doing" | "done";

export interface DocsFolder {
    id: string;
    vaultId: string;
    parentId: string | null;
    name: string;
    sortOrder: number;
}

export interface NoteSummary {
    id: string;
    vaultId: string;
    title: string;
    folderId: string | null;
    kind: NoteKind;
    stream: string | null;
    modifiedAt: string | null;
}

/** exists=false 면 아직 없는 노트를 가리키는 링크. rel=origin 은 frontmatter origin */
export interface NoteLink {
    title: string;
    rel: "link" | "origin";
    exists: boolean;
}

export interface Note {
    id: string;
    vaultId: string;
    title: string;
    /** frontmatter 포함 Markdown 원문 */
    content: string;
    folderId: string | null;
    kind: NoteKind;
    stream: string | null;
    origin: string | null;
    version: number;
    tags: string[];
    links: NoteLink[];
    createdAt: string | null;
    modifiedAt: string | null;
}

export interface NoteRequest {
    title?: string;
    content?: string;
    folderId?: string | null;
    /** 생성 대상 vault (생략 = 내 Private, folderId 가 있으면 그 폴더의 vault) */
    vaultId?: string;
    /** 수정 시 필수 (낙관적 잠금) */
    version?: number;
}

export interface NoteFilters {
    /** 생략·"ALL" = 통합 뷰 */
    vaultId?: VaultScope;
    /** "" = 최상위만, 생략 = 전체 */
    folderId?: string;
    q?: string;
    kind?: NoteKind;
    stream?: string;
    tag?: string;
    origin?: string;
}

export interface NoteVersion {
    version: number;
    title: string;
    content: string;
    editedBy: string | null;
    editedAt: string;
}

export interface DeriveRequest {
    title: string;
    stream?: string | null;
    kind?: NoteKind;
}

export interface DocsTask {
    noteId: string;
    noteTitle: string;
    /** 본문 줄 번호(0부터) */
    lineNo: number;
    text: string;
    status: TaskStatus;
    dueDt: string | null;
}

export interface TaskFilters {
    status?: TaskStatus;
    tag?: string;
    stream?: string;
    dueBefore?: string;
}

export interface LineageNode {
    id: string;
    title: string;
    kind: NoteKind;
    stream: string | null;
    /** origin 노트 제목. 루트는 null */
    origin: string | null;
}

// Docs 노트 Markdown 도우미. 규칙은 d94-query DocsMarkdownIndexer 와 짝(화면 표시·mock 용, 원본 색인은 서버).

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const WIKILINK = /\[\[([^[\]|#\n]+)(?:#[^[\]|\n]*)?(?:\|([^[\]\n]*))?]]/g;
const TAG = /(?<![\p{L}\p{N}_&/#])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gu;
export const TASK_LINE = /^(\s*[-*] \[)([ xX/])(] )(.+)$/;
export const KINDS: NoteKind[] = ["idea", "doc", "task", "knowledge"];
export const KIND_LABEL: Record<NoteKind, string> = {idea: "아이디어", doc: "문서", task: "Task", knowledge: "지식"};

/** frontmatter 를 뺀 본문 */
export function stripFrontmatter(content: string): string {
    return content.replace(FRONTMATTER, "");
}

/** frontmatter 의 단순 `key: value` 만 읽는다 (화면 표시용). ponytail: 중첩 YAML 은 서버 색인 결과를 쓴다 */
export function readFrontmatter(content: string): Record<string, string> {
    const m = FRONTMATTER.exec(content);
    if (!m) return {};
    const out: Record<string, string> = {};
    for (const line of m[1].split(/\r?\n/)) {
        const kv = /^([\w-]+)\s*:\s*(.*)$/.exec(line);
        if (kv) out[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "");
    }
    return out;
}

/** "[[A]]" · "A" → A */
export function linkTitle(v: string | undefined): string | null {
    if (!v) return null;
    const m = /\[\[([^[\]|#\n]+)/.exec(v);
    const t = (m ? m[1] : v).trim();
    return t || null;
}

export function extractLinks(content: string): string[] {
    const body = stripFrontmatter(content);
    return [...new Set([...body.matchAll(WIKILINK)].map((m) => m[1].trim()).filter(Boolean))];
}

export function extractTags(content: string): string[] {
    const body = stripFrontmatter(content);
    return [...new Set([...body.matchAll(TAG)].map((m) => m[1]).filter((t) => !/^\d+$/.test(t)))];
}

export function statusOf(mark: string): TaskStatus {
    return mark === "x" || mark === "X" ? "done" : mark === "/" ? "doing" : "todo";
}

export function markOf(status: TaskStatus): string {
    return status === "done" ? "x" : status === "doing" ? "/" : " ";
}

export function extractTasks(content: string): { lineNo: number; text: string; status: TaskStatus; dueDt: string | null }[] {
    const fmLines = (FRONTMATTER.exec(content)?.[0].match(/\n/g) ?? []).length;
    return content.split(/\r?\n/).flatMap((line, i) => {
        if (i < fmLines) return [];
        const m = TASK_LINE.exec(line);
        if (!m) return [];
        return [{lineNo: i, text: m[4].trim(), status: statusOf(m[2]), dueDt: /📅\s*(\d{4}-\d{2}-\d{2})/.exec(m[4])?.[1] ?? null}];
    });
}

/** 노트 링크용 href. react-markdown 이 그대로 통과시키고, 화면의 a 컴포넌트가 가로챈다 */
export const NOTE_HREF = "#note:";

/** [[A]]·[[A|별칭]]·[[A#h]] → Markdown 링크 [별칭](#note:A) */
export function toMarkdownLinks(body: string): string {
    return body.replace(WIKILINK, (_, title: string, alias?: string) =>
        `[${(alias || title).trim()}](${NOTE_HREF}${encodeURIComponent(title.trim())})`);
}

export function titleFromHref(href: string | undefined): string | null {
    return href?.startsWith(NOTE_HREF) ? decodeURIComponent(href.slice(NOTE_HREF.length)) : null;
}

// ── 모바일 보기 모드: Markdown → WebView 용 HTML 본문 ──

const escapeHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 본문의 원시 HTML 은 글자로 보인다. WebView 에 토큰이 있으므로 남이 쓴 노트(Team vault)의 스크립트가 돌면 안 된다
marked.use({ gfm: true, renderer: { html: ({ text }) => escapeHtml(text) } });

/** frontmatter 를 빼고 [[링크]] 를 #note: 링크로 바꾼 뒤 HTML 로. mermaid·이미지·링크 처리는 WebView 스크립트 몫 */
export function noteHtml(content: string): string {
    return marked.parse(toMarkdownLinks(stripFrontmatter(content)), { async: false });
}

/** 웹이 노트에 넣는 이미지 주소 (/api/proxy 경유). 모바일도 같은 형식으로 넣어야 웹에서 보인다 */
export const DOCS_IMAGE_PREFIX = '/api/proxy/v1/docs/images/';
export const docsImageMarkdown = (id: string) => `![이미지](${DOCS_IMAGE_PREFIX}${id})`;
