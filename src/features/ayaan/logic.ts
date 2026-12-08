// d94-web types/ayaan.ts + ayaan/format.ts·tasks/taskBody.ts·tasks/planStage.ts 복사 (순수 로직, CSS 상수 제외)
export type ToolCd = "CLAUDE" | "CODEX" | "ANTIGRAVITY" | "CURSOR";
export const TOOLS: ToolCd[] = ["CLAUDE", "CODEX", "ANTIGRAVITY", "CURSOR"];

export interface Quota {
    toolCd: ToolCd;
    windowCd: string;
    usedPct: number | null;
    usedTokens: number | null;
    limitTokens: number | null;
    resetsAt: string | null;
    status: string;
    source: string;
    observedAt: string | null;
}
export interface QuotaResponse {
    quotas: Quota[];
    warnings: string[];
}

export type TaskStatus = "QUEUED" | "RUNNING" | "PAUSED" | "DONE" | "FAILED" | "CANCELLED";
export const TASK_STATUSES: TaskStatus[] = ["QUEUED", "RUNNING", "PAUSED", "DONE", "FAILED", "CANCELLED"];

export interface AyaanTask {
    id: string;
    issueKey: string | null;
    source: string;
    projectKey: string | null;
    workspacePath: string | null;
    prompt: string | null;
    toolCd: ToolCd;
    exhaustPolicy: string | null;
    fallbackTools: string | null;
    status: TaskStatus;
    cliSessionId: string | null;
    resumeAt: string | null;
    pauseReason: string | null;
    resumeCount: number;
    resultSummary: string | null;
    failReason: string | null;
    startedAt: string | null;
    finishedAt: string | null;
    createdAt: string;
}
export interface TaskRun {
    id: string;
    runSeq: number;
    toolCd: ToolCd;
    outcome: string | null;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    costUsd: number | null;
    exitCode: number | null;
    startedAt: string | null;
    endedAt: string | null;
}
export interface TokenTotals {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    costUsd: number;
}
export interface AyaanTaskDetail extends AyaanTask {
    runs: TaskRun[];
    tokenTotals: TokenTotals;
    logTail: string | null;
}
export interface CreateTaskRequest {
    issueKey?: string;
    prompt?: string;
    projectKey?: string;
    tool?: ToolCd;
    exhaustPolicy?: string;
    fallbackTools?: string;
    source: "WEB";
}

export type ConfigValues = Record<string, string>;

export interface AyaanTool {
    toolCd: ToolCd;
    enabled: boolean;
    authMode: string;
    planName: string | null;
    apiKeyRef: string | null;
    model: string | null;
    maxConcurrency: number;
    fallbackResetRule: string | null;
    budgetTokens: number | null;
    budgetPeriod: string | null;
}
export interface AyaanRepo {
    repoNm: string;
    gitUrl: string;
    baseBranch: string;
    deployBranch: string | null;
    sortOrd: number;
}
export interface AyaanWorkspace {
    projectKey: string;
    workspacePath: string | null;
    defaultTool: ToolCd;
    promptTemplate: string | null;
    repos: AyaanRepo[];
}
export type PlanStage = "PREPARING" | "RUNNING" | "MERGING" | "DEPLOYING" | "CLEANING" | "DONE" | "HALTED" | "CANCELLED";
export interface AyaanPlan {
    id: string;
    projectKey: string;
    milestoneId: string;
    milestoneKey: string;
    stage: PlanStage;
    currentIssueKey: string | null;
    lastError: string | null;
    startedAt: string;
    endedAt: string | null;
    done: number;
    total: number;
}
export interface AyaanMilestone {
    id: string;
    name: string;
}
export interface SetupStep {
    step: number;
    ok: boolean;
    items: { name: string; ok: boolean; detail: string }[];
}

/** ayaan 타임스탬프는 zone 없는 UTC ISO → 'Z' 를 붙여 Asia/Seoul 로 표시 */
export function fmtTime(iso: string | null | undefined): string {
    if (!iso) return "-";
    const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z");
    return d.toLocaleString("ko-KR", {timeZone: "Asia/Seoul", hour12: false});
}
export function remaining(iso: string | null | undefined, now = Date.now()): string {
    if (!iso) return "-";
    const ms = new Date(/[zZ]$/.test(iso) ? iso : iso + "Z").getTime() - now;
    if (ms <= 0) return "곧 reset";
    const m = Math.floor(ms / 60000);
    return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`;
}
export const fmtNum = (n: number | null | undefined) => (n == null ? "-" : n.toLocaleString("ko-KR"));
export const ESTIMATED_SOURCES = ["USAGE_API", "RULE", "LIMIT_ERROR"];
/** ayaan 오류 응답: message(400 등) 또는 data(422 필드 오류) 를 그대로 보여준다 */
export function ayaanError(e: unknown, fallback: string): string {
    const body = (e as { response?: { data?: { message?: string; data?: unknown } } })?.response?.data;
    if (body?.message) return body.message;
    const d = body?.data;
    if (d && typeof d === "object") return Object.entries(d).map(([k, v]) => `${k}: ${v}`).join(", ");
    return typeof d === "string" && d ? d : fallback;
}
/** 작업공간 정리: 서버는 DONE/CANCELLED 만 허용 */
export const canCleanWorkspace = (status: string) => status === "DONE" || status === "CANCELLED";
/** 정리 409 중 미push 변경만 고정 문구, 나머지(진행 중 등)는 서버 메시지 */
export function cleanError(e: unknown): string {
    const r = (e as { response?: { status?: number; data?: { message?: string } } })?.response;
    if (r?.status === 409 && r.data?.message?.includes("unpushed")) return "push되지 않은 변경이 있어 정리하지 않았습니다.";
    return ayaanError(e, "요청에 실패했습니다.");
}


export interface TaskForm {
    projectKey: string;
    issueKey: string;
    prompt: string;
    tool: string;
    policy: string;
}

/** 폼 → 작업 등록 본문. 이슈를 고르면 이슈로, 아니면 고른 프로젝트 작업공간에서 프롬프트로 실행. */
export function toCreateBody(f: TaskForm): CreateTaskRequest | string {
    if (!f.projectKey) return "프로젝트를 선택하세요.";
    if (!f.issueKey && !f.prompt.trim()) return "이슈를 고르거나 프롬프트를 입력하세요.";
    return {
        ...(f.issueKey ? {issueKey: f.issueKey} : {prompt: f.prompt.trim(), projectKey: f.projectKey}),
        ...(f.tool ? {tool: f.tool as ToolCd} : {}),
        ...(f.policy ? {exhaustPolicy: f.policy} : {}),
        source: "WEB",
    };
}


const CURRENT: Partial<Record<PlanStage, number>> = {PREPARING: 0, RUNNING: 1, MERGING: 2, DEPLOYING: 3, CLEANING: 4};

/** "준비 › 실행 d/t › 머지 › 배포 › 정리" 에서 현재 단계를 [ ] 로 감싼다. HALTED/CANCELLED 는 접두어만 */
export function planStageLabel(p: AyaanPlan): string {
    const label = ["준비", `실행 ${p.done}/${p.total}`, "머지", "배포", "정리"]
        .map((s, i) => (CURRENT[p.stage] === i ? `[${s}]` : s)).join(" › ");
    return p.stage === "HALTED" ? `중단: ${label}` : p.stage === "CANCELLED" ? `취소: ${label}` : label;
}
