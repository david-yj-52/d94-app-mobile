// d94-web lib/api/ciraDocs.ts 일부 — 이슈 ↔ Docs 연계
import { api } from '../../../shared/api';

export interface LinkedDoc { noteId: string; vaultId: string; title: string }
export interface IssueDocs { main: LinkedDoc | null; derived: LinkedDoc[] }

const p = (projectId: string) => `/v1/projects/${projectId}`;

export async function getIssueDocs(projectId: string, issueId: string): Promise<IssueDocs> {
  return (await api.get(`${p(projectId)}/issues/${issueId}/docs`)).data.data;
}

/** 메인 노트가 없으면 만든다 */
export async function ensureIssueMainDoc(projectId: string, issueId: string): Promise<IssueDocs> {
  return (await api.post(`${p(projectId)}/issues/${issueId}/docs`)).data.data;
}
