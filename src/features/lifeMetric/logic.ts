// d94-web types/lifeMetric.ts + components/lifeMetric/formulaRef.ts 복사 (순수 로직 — node 로 체크)
/** d94-query /api/v1/life-metric (삶의 수치화). 날짜는 백엔드 LocalDateTime 문자열 */
export type InputMode = "BASELINE" | "LOG";
export type InputType = "NUMBER" | "DATE";

/** 지표의 입력 항목. BASELINE = 고정 기준값, LOG = 수시로 쌓는 기록(수식에서 sum/avg/count 로 집계) */
export interface InputField {
    key: string;
    label: string;
    type: InputType;
    unit?: string;
    mode: InputMode;
}

export interface MetricTemplate {
    id: string;
    code: string;
    name: string;
    inputSchema: InputField[];
    defaultFormula: string;
    outputUnit: string | null;
}

export interface Metric {
    id: string;
    templateId: string | null;
    code: string;
    name: string;
    inputSchema: InputField[];
    formula: string;
    outputUnit: string | null;
    /** 기준값: 숫자 또는 텍스트(날짜 yyyy-MM-dd) */
    inputs: Record<string, number | string>;
    /** 지금 평가한 값. 계산할 수 없으면 null + error */
    value: number | null;
    error: string | null;
    createdAt: string;
    modifiedAt: string;
}

/** templateId 를 주고 formula 를 비우면 템플릿의 스키마·수식·단위를 쓴다. code 는 생성 후 바꿀 수 없다 */
export interface MetricRequest {
    templateId?: string | null;
    code?: string;
    name?: string;
    inputSchema?: InputField[];
    formula?: string;
    outputUnit?: string | null;
}

export interface MetricLog {
    id: number;
    inputKey: string;
    value: number;
    note: string | null;
    recordedAt: string;
}

export interface LogRequest {
    inputKey: string;
    value: number;
    note?: string;
    recordedAt?: string;
}

export interface EvaluateResult {
    value: number | null;
    unit: string | null;
    error: string | null;
}

/** 커서 바로 앞의 `@부분코드` — 자동완성 대상. 없으면 null */
export function refQueryAt(text: string, caret: number): string | null {
    const m = /@([a-z0-9_]*)$/.exec(text.slice(0, caret));
    return m ? m[1] : null;
}

/** 커서 앞 `@부분코드` 를 `@code ` 로 바꾸고 새 커서 위치를 돌려준다 */
export function insertRef(text: string, caret: number, code: string): { text: string; caret: number } {
    const q = refQueryAt(text, caret) ?? "";
    const start = caret - q.length;
    const insert = `${code} `;
    return {text: text.slice(0, start) + insert + text.slice(caret), caret: start + insert.length};
}

/** 지표 값 표시: 큰 수는 천 단위 구분, 소수는 2자리까지 */
export function formatValue(v: number | null): string {
    if (v == null) return "—";
    return v.toLocaleString("ko-KR", {maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2});
}

export const FORMULA_HINT = '사칙연산 · 괄호 · now() · daysBetween(a, b) · sum|avg|count(로그키[, 최근N일]) · @지표코드';

/** 한 키의 기록을 오래된 순 차트 점으로 (서버는 최신순) */
export function seriesOf(logs: MetricLog[], key: string): { label: string; value: number }[] {
    return logs.filter((l) => l.inputKey === key).slice().reverse()
        .map((l) => ({label: l.recordedAt.slice(0, 10), value: l.value}));
}

/** 텍스트 입력 → 기준값: 빈 칸 null(삭제), 숫자면 number, 아니면 문자열(날짜) */
export function parseInput(v: string): number | string | null {
    const t = v.trim();
    if (t === '') return null;
    return isNaN(Number(t)) ? t : Number(t);
}
