import { useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, errorMessage, type ApiResponse } from '../../shared/api';
import { LineChart } from '../../shared/LineChart';
import { Button, Chip, colors, ui } from '../../shared/ui';
import { NoteView } from '../docs/NoteView';
import { createMilestone, getMilestoneProgress, getMilestones, updateMilestone } from './api/milestones';
import { getProject } from './api/projects';
import { getBurndown, getCfd, getVelocity } from './api/reports';
import { getSprints } from './api/sprints';
import { archiveVersion, createVersion, getReleaseNotes, getVersions, releaseVersion } from './api/versions';
import { createWikiPage, getWikiPage, getWikiTree, getWikiVersions, updateWikiPage, type WikiPageSummary } from './api/wiki';
import type { MilestoneResponse } from './types/milestone';

const onError = (e: unknown) => Alert.alert('실패', errorMessage(e));

// ── 4-5 버전 · 마일스톤 ────────────────────────────────────────────────────────

export function VersionsTab({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const versions = useQuery({ queryKey: ['cira', 'versions', projectId], queryFn: () => getVersions(projectId) });
  const milestones = useQuery({ queryKey: ['cira', 'milestones', projectId], queryFn: () => getMilestones(projectId) });
  const [vName, setVName] = useState('');
  const [mName, setMName] = useState('');
  const [mDue, setMDue] = useState('');
  const [notesFor, setNotesFor] = useState<string | null>(null);
  const notes = useQuery({ queryKey: ['cira', 'release-notes', notesFor], queryFn: () => getReleaseNotes(notesFor!), enabled: !!notesFor });
  const done = () => qc.invalidateQueries({ queryKey: ['cira'] });

  const addV = useMutation({ mutationFn: () => createVersion(projectId, { versionName: vName.trim() }), onSuccess: () => (setVName(''), done()), onError });
  const vAct = useMutation({ mutationFn: (a: { id: string; release: boolean }) => (a.release ? releaseVersion(a.id) : archiveVersion(a.id)), onSuccess: done, onError });
  const addM = useMutation({
    mutationFn: () => createMilestone(projectId, { name: mName.trim(), dueDate: /^\d{4}-\d{2}-\d{2}$/.test(mDue) ? mDue : undefined }),
    onSuccess: () => (setMName(''), setMDue(''), done()),
    onError,
  });
  const toggleM = useMutation({ mutationFn: (m: MilestoneResponse) => updateMilestone(m.id, { status: m.status === 'OPEN' ? 'CLOSED' : 'OPEN' }), onSuccess: done, onError });

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <View style={ui.card}>
        <Text style={ui.h2}>버전</Text>
        <View style={ui.row}>
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="새 버전 (예: 1.2.0)" value={vName} onChangeText={setVName} accessibilityLabel="새 버전" />
          <Button title="추가" disabled={!vName.trim()} busy={addV.isPending} onPress={() => addV.mutate()} />
        </View>
        {versions.data?.map((v) => (
          <View key={v.id} style={{ paddingVertical: 6, gap: 2 }}>
            <View style={ui.between}>
              <Text style={ui.text}>{v.versionName}</Text>
              <Text style={ui.muted}>{v.status}</Text>
            </View>
            <Text style={ui.muted}>예정 {v.plannedReleaseDate ?? '-'}{v.releasedAt ? ` · 릴리스 ${v.releasedAt.slice(0, 10)}` : ''}</Text>
            <View style={ui.row}>
              {(v.status === 'PLANNING' || v.status === 'ACTIVE') && <Chip label="릴리스" on={false} onPress={() => vAct.mutate({ id: v.id, release: true })} />}
              {v.status === 'RELEASED' && <Chip label="보관" on={false} onPress={() => vAct.mutate({ id: v.id, release: false })} />}
              <Chip label="릴리스 노트" on={false} onPress={() => setNotesFor(v.id)} />
            </View>
          </View>
        ))}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>마일스톤</Text>
        <TextInput style={ui.input} placeholder="새 마일스톤" value={mName} onChangeText={setMName} accessibilityLabel="새 마일스톤" />
        <View style={ui.row}>
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="마감 YYYY-MM-DD (선택)" value={mDue} onChangeText={setMDue} accessibilityLabel="마일스톤 마감" />
          <Button title="추가" disabled={!mName.trim()} busy={addM.isPending} onPress={() => addM.mutate()} />
        </View>
        {milestones.data?.map((m) => <MilestoneRow key={m.id} m={m} onToggle={() => toggleM.mutate(m)} />)}
      </View>

      <Modal visible={!!notesFor} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setNotesFor(null)}>
        <ScrollView contentContainerStyle={ui.screen}>
          <View style={ui.between}>
            <Text style={ui.h1}>{notes.data?.versionName ?? '릴리스 노트'}</Text>
            <Pressable onPress={() => setNotesFor(null)} accessibilityRole="button"><Text style={ui.link}>닫기</Text></Pressable>
          </View>
          {notes.isLoading && <ActivityIndicator />}
          {notes.data?.groups.map((g) => (
            <View key={g.category} style={ui.card}>
              <Text style={ui.h2}>{g.category}</Text>
              {g.issues.map((i) => <Text key={i.id} style={ui.text}><Text style={ui.mono}>{i.issueKey}</Text> {i.title}</Text>)}
            </View>
          ))}
        </ScrollView>
      </Modal>
    </ScrollView>
  );
}

function MilestoneRow({ m, onToggle }: { m: MilestoneResponse; onToggle: () => void }) {
  const progress = useQuery({ queryKey: ['cira', 'milestone-progress', m.id], queryFn: () => getMilestoneProgress(m.id) });
  const pct = Math.round(progress.data?.percentage ?? 0);
  return (
    <View style={{ paddingVertical: 6, gap: 4 }}>
      <View style={ui.between}>
        <Text style={[ui.text, m.status === 'CLOSED' && { color: colors.sub }]}>{m.name}</Text>
        <Chip label={m.status === 'OPEN' ? '닫기' : '다시 열기'} on={false} onPress={onToggle} />
      </View>
      <View style={{ height: 6, backgroundColor: colors.line, borderRadius: 3 }} accessibilityLabel={`진행률 ${pct}%`}>
        <View style={{ width: `${pct}%`, height: 6, backgroundColor: '#16a34a', borderRadius: 3 }} />
      </View>
      <Text style={ui.muted}>{progress.data ? `${progress.data.completed}/${progress.data.total} (${pct}%)` : '…'} · 마감 {m.dueDate ?? '-'}</Text>
    </View>
  );
}

// ── 4-6 위키 ───────────────────────────────────────────────────────────────────

function flatten(pages: WikiPageSummary[], parentId: string | null = null, depth = 0): { p: WikiPageSummary; depth: number }[] {
  return pages
    .filter((p) => p.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .flatMap((p) => [{ p, depth }, ...flatten(pages, p.id, depth + 1)]);
}

export function WikiTab({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const tree = useQuery({ queryKey: ['cira', 'wiki', projectId], queryFn: () => getWikiTree(projectId) });
  const [pageId, setPageId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [edit, setEdit] = useState<{ title: string; content: string; parentId?: string; isNew: boolean } | null>(null);
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const pid = pageId ?? flatten(tree.data ?? [])[0]?.p.id;
  const page = useQuery({ queryKey: ['cira', 'wiki-page', pid], queryFn: () => getWikiPage(pid!), enabled: !!pid });
  const versions = useQuery({ queryKey: ['cira', 'wiki-versions', pid], queryFn: () => getWikiVersions(pid!), enabled: history && !!pid });

  const save = useMutation({
    mutationFn: () =>
      edit!.isNew
        ? createWikiPage(projectId, { title: edit!.title.trim(), content: edit!.content, parentId: edit!.parentId })
        : updateWikiPage(pid!, { title: edit!.title.trim(), content: edit!.content, parentId: page.data?.parentId ?? undefined }),
    onSuccess: (p) => (setEdit(null), setPageId(p.id), qc.invalidateQueries({ queryKey: ['cira'] })),
    onError,
  });

  if (tree.isLoading) return <ActivityIndicator style={{ marginTop: 24 }} />;

  if (edit) {
    return (
      <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
        <TextInput style={[ui.input, ui.h2]} placeholder="제목" value={edit.title} onChangeText={(t) => setEdit({ ...edit, title: t })} accessibilityLabel="위키 제목" />
        <TextInput style={[ui.input, ui.mono, { minHeight: 320, textAlignVertical: 'top' }]} multiline autoCapitalize="none" value={edit.content}
          onChangeText={(t) => setEdit({ ...edit, content: t })} accessibilityLabel="위키 본문" />
        <View style={ui.row}>
          <Button title="저장" disabled={!edit.title.trim()} busy={save.isPending} onPress={() => save.mutate()} />
          <Button title="취소" variant="secondary" onPress={() => setEdit(null)} />
        </View>
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={[ui.row, { paddingHorizontal: 12, paddingBottom: 8 }]}>
        <Chip label="☰ 페이지" on={false} onPress={() => setDrawer(true)} />
        <Chip label="+ 새 페이지" on={false} onPress={() => setEdit({ title: '', content: '', isNew: true })} />
        {page.data && (
          <>
            <Chip label="+ 하위" on={false} onPress={() => setEdit({ title: '', content: '', parentId: page.data!.id, isNew: true })} />
            <Chip label="편집" on={false} onPress={() => setEdit({ title: page.data!.title, content: page.data!.content, isNew: false })} />
            <Chip label="이력" on={history} onPress={() => setHistory((h) => !h)} />
          </>
        )}
      </View>
      {!pid && <Text style={[ui.muted, { padding: 16 }]}>위키 페이지가 없습니다.</Text>}
      {history && (
        <View style={[ui.card, { marginHorizontal: 12 }]}>
          {versions.data?.map((v) => (
            <Pressable key={v.version} onPress={() => setPreview(v.content)} accessibilityRole="button">
              <Text style={ui.text}>v{v.version} · {v.createdBy} · {v.createdAt.slice(0, 16).replace('T', ' ')}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {page.data && (
        <>
          <Text style={[ui.h1, { paddingHorizontal: 16 }]}>{page.data.title}</Text>
          <Text style={[ui.muted, { paddingHorizontal: 16 }]}>v{page.data.version} · {page.data.createdBy} · {page.data.updatedAt.slice(0, 10)}</Text>
          {/* Markdown 렌더러는 Docs 보기 컴포넌트 재사용 */}
          <NoteView content={page.data.content} missing={[]} onOpenTitle={() => undefined} />
        </>
      )}
      <Modal visible={drawer} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDrawer(false)}>
        <ScrollView contentContainerStyle={ui.screen}>
          <View style={ui.between}>
            <Text style={ui.h1}>위키</Text>
            <Pressable onPress={() => setDrawer(false)} accessibilityRole="button"><Text style={ui.link}>닫기</Text></Pressable>
          </View>
          {flatten(tree.data ?? []).map(({ p, depth }) => (
            <Pressable key={p.id} onPress={() => (setPageId(p.id), setDrawer(false))} style={{ paddingLeft: depth * 16, paddingVertical: 6 }} accessibilityRole="button">
              <Text style={[ui.text, p.id === pid && { color: colors.brand, fontWeight: '700' }]}>{p.title}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </Modal>
      <Modal visible={!!preview} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setPreview(null)}>
        <View style={[ui.between, { padding: 16 }]}>
          <Text style={ui.h2}>이전 버전 (읽기 전용)</Text>
          <Pressable onPress={() => setPreview(null)} accessibilityRole="button"><Text style={ui.link}>닫기</Text></Pressable>
        </View>
        {preview !== null && <NoteView content={preview} missing={[]} onOpenTitle={() => undefined} />}
      </Modal>
    </View>
  );
}

// ── 4-6 프로젝트 정보 (읽기 전용) ─────────────────────────────────────────────

interface Member { userId: string; email: string; userNm: string; role: string }

export function InfoTab({ projectId }: { projectId: string }) {
  const project = useQuery({ queryKey: ['cira', 'project', projectId], queryFn: () => getProject(projectId) });
  const members = useQuery({
    queryKey: ['cira', 'members', projectId],
    queryFn: async () => (await api.get<ApiResponse<Member[]>>(`/v1/projects/${projectId}/members`)).data.data,
  });
  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <View style={ui.card}>
        <Text style={ui.h2}>{project.data?.name}</Text>
        <Text style={[ui.muted, ui.mono]}>{project.data?.key} · {project.data?.projectTypeNm ?? project.data?.projectType ?? ''}</Text>
        {!!project.data?.description && <Text style={ui.text}>{project.data.description}</Text>}
        <Text style={ui.muted}>설정 편집(필드·워크플로우·자동화·Git)은 웹에서 합니다.</Text>
      </View>
      <View style={ui.card}>
        <Text style={ui.h2}>멤버 ({members.data?.length ?? 0})</Text>
        {members.data?.map((m) => (
          <View key={m.userId} style={ui.between}>
            <Text style={ui.text}>{m.userNm} <Text style={ui.muted}>{m.email}</Text></Text>
            <Text style={ui.muted}>{m.role}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

// ── 4-5 리포트 (후순위 — 최소 표시) ────────────────────────────────────────────

export function ReportsTab({ projectId }: { projectId: string }) {
  const sprints = useQuery({ queryKey: ['cira', 'sprints', projectId], queryFn: () => getSprints(projectId) });
  const active = sprints.data?.find((s) => s.sprintStat === 'Active');
  const burndown = useQuery({ queryKey: ['cira', 'burndown', active?.id], queryFn: () => getBurndown(active!.id), enabled: !!active });
  const velocity = useQuery({ queryKey: ['cira', 'velocity', projectId], queryFn: () => getVelocity(projectId, 6) });
  const end = new Date().toISOString().slice(0, 10);
  const start = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const cfd = useQuery({ queryKey: ['cira', 'cfd', projectId, start], queryFn: () => getCfd(projectId, start, end) });
  const maxV = Math.max(1, ...(velocity.data ?? []).map((v) => Math.max(v.committed, v.completed)));

  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <View style={ui.card}>
        <Text style={ui.h2}>번다운{active ? ` · ${active.sprintNm}` : ''}</Text>
        {!active && <Text style={ui.muted}>진행 중 스프린트가 없습니다.</Text>}
        {burndown.data && (
          <>
            <LineChart points={burndown.data.actualBurndown.map((p) => ({ label: p.date.slice(5), value: p.remainingPoints }))} />
            <Text style={ui.muted}>전체 {burndown.data.totalPoints}pt · 이상선 {burndown.data.idealBurndown[0]?.remainingPoints ?? '-'} → 0</Text>
          </>
        )}
      </View>
      <View style={ui.card}>
        <Text style={ui.h2}>Velocity (최근 6 스프린트)</Text>
        {velocity.data?.map((v) => (
          <View key={v.sprintName} style={{ gap: 2 }} accessibilityLabel={`${v.sprintName} 약속 ${v.committed} 완료 ${v.completed}`}>
            <Text style={ui.muted}>{v.sprintName} · {v.completed}/{v.committed}</Text>
            <View style={{ height: 6, width: `${(v.committed / maxV) * 100}%`, backgroundColor: colors.line, borderRadius: 3 }} />
            <View style={{ height: 6, width: `${(v.completed / maxV) * 100}%`, backgroundColor: colors.brand, borderRadius: 3 }} />
          </View>
        ))}
      </View>
      <View style={ui.card}>
        <Text style={ui.h2}>CFD (최근 30일)</Text>
        {cfd.data?.statuses.map((s) => (
          <View key={s}>
            <Text style={ui.muted}>{s} · 현재 {cfd.data!.data[s]?.at(-1) ?? 0}</Text>
            <LineChart points={(cfd.data!.data[s] ?? []).map((v, i) => ({ label: cfd.data!.dates[i]?.slice(5) ?? '', value: v }))} />
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
