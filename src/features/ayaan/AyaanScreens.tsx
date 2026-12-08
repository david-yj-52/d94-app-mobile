import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { Button, Chip, colors, ui } from '../../shared/ui';
import type { RootStackParamList } from '../../navigation';
import { getProjects } from '../docs/api';
import {
  cancelPlan,
  cancelTask,
  cleanTaskWorkspace,
  createPlan,
  createTask,
  getConfig,
  getMilestones,
  getPlans,
  getPlugins,
  getQuotas,
  getSetupCheck,
  getTask,
  getTasks,
  getTools,
  putConfig,
  putTool,
  refreshQuotas,
  resumePlan,
  resumeTask,
  sendTestNotify,
  syncPlugins,
} from './api';
import {
  ayaanError,
  canCleanWorkspace,
  cleanError,
  ESTIMATED_SOURCES,
  fmtNum,
  fmtTime,
  planStageLabel,
  remaining,
  TASK_STATUSES,
  toCreateBody,
  TOOLS,
  type AyaanTask,
} from './logic';
import { SETUP_STEPS } from './setupSteps';

type P<K extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, K>;
const fail = (fallback: string) => (e: unknown) => Alert.alert('실패', ayaanError(e, fallback));
const POLL_MS = 30_000;

const STATUS_COLOR: Record<string, string> = {
  RUNNING: colors.brand, PAUSED: colors.warn, DONE: '#16a34a', FAILED: colors.danger, QUEUED: colors.sub, CANCELLED: colors.sub,
};
const StatusText = ({ s }: { s: string }) => <Text style={{ fontSize: 12, fontWeight: '700', color: STATUS_COLOR[s] ?? colors.sub }}>{s}</Text>;

function TaskRow({ t, onPress }: { t: AyaanTask; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingVertical: 8, gap: 2 }} accessibilityRole="button">
      <View style={ui.between}>
        <Text style={[ui.text, { flex: 1 }]} numberOfLines={1}>{t.issueKey ?? t.prompt ?? t.id}</Text>
        <StatusText s={t.status} />
      </View>
      <Text style={ui.muted}>{t.toolCd} · {fmtTime(t.createdAt)}{t.pauseReason ? ` · ${t.pauseReason}` : ''}</Text>
    </Pressable>
  );
}

// ── 3-4 대시보드 ───────────────────────────────────────────────────────────────

export function AyaanDashboardScreen({ navigation }: P<'Ayaan'>) {
  const qc = useQueryClient();
  const quotas = useQuery({ queryKey: ['ayaan', 'quotas'], queryFn: getQuotas, refetchInterval: POLL_MS });
  const tasks = useQuery({ queryKey: ['ayaan', 'tasks', {}], queryFn: () => getTasks(), refetchInterval: POLL_MS });
  const collect = useMutation({ mutationFn: refreshQuotas, onSuccess: (d) => qc.setQueryData(['ayaan', 'quotas'], d), onError: fail('수집에 실패했습니다.') });
  const active = (tasks.data ?? []).filter((t) => t.status === 'RUNNING' || t.status === 'PAUSED' || t.status === 'QUEUED');

  return (
    <ScrollView contentContainerStyle={ui.screen}
      refreshControl={<RefreshControl refreshing={quotas.isRefetching} onRefresh={() => { void (quotas.refetch(), tasks.refetch()); }} />}>
      <View style={ui.row}>
        <Button title="지금 수집" onPress={() => collect.mutate()} busy={collect.isPending} />
        <Button title="작업" variant="secondary" onPress={() => navigation.navigate('AyaanTasks')} />
        <Button title="설정" variant="secondary" onPress={() => navigation.navigate('AyaanSettings')} />
        <Button title="셋업" variant="secondary" onPress={() => navigation.navigate('AyaanSetup')} />
      </View>
      {quotas.data?.warnings.map((w) => (
        <Text key={w} style={{ backgroundColor: '#fef3c7', color: colors.warn, padding: 10, borderRadius: 8 }}>{w}</Text>
      ))}
      {quotas.isLoading && <ActivityIndicator />}
      {quotas.error && <Text style={ui.error}>{ayaanError(quotas.error, '사용률을 불러오지 못했습니다.')}</Text>}
      {TOOLS.map((tool) => {
        const qs = (quotas.data?.quotas ?? []).filter((q) => q.toolCd === tool);
        if (qs.length === 0) return null;
        return (
          <View key={tool} style={ui.card}>
            <Text style={ui.h2}>{tool}</Text>
            {qs.map((q) => {
              const est = ESTIMATED_SOURCES.includes(q.source);
              const pct = Math.min(100, Math.max(0, q.usedPct ?? 0));
              return (
                <View key={q.windowCd} style={{ gap: 4 }} accessibilityLabel={`${tool} ${q.windowCd} 사용률 ${pct}%`}>
                  <View style={ui.between}>
                    <Text style={[ui.text, est && { color: colors.sub }]}>
                      {q.windowCd} · {q.usedPct == null ? '-' : `${pct}%`}{est ? ' (추정)' : ''}
                    </Text>
                    <Text style={ui.muted}>{q.status}</Text>
                  </View>
                  <View style={{ height: 8, backgroundColor: colors.line, borderRadius: 4 }}>
                    <View style={{ width: `${pct}%`, height: 8, borderRadius: 4, backgroundColor: pct >= 90 ? colors.danger : pct >= 70 ? colors.warn : colors.brand }} />
                  </View>
                  <Text style={ui.muted}>reset {remaining(q.resetsAt)} ({fmtTime(q.resetsAt)})</Text>
                </View>
              );
            })}
          </View>
        );
      })}
      <View style={ui.card}>
        <Text style={ui.h2}>진행·중단 작업 ({active.length})</Text>
        {active.length === 0 && <Text style={ui.muted}>없음</Text>}
        {active.map((t) => <TaskRow key={t.id} t={t} onPress={() => navigation.navigate('AyaanTaskDetail', { id: t.id })} />)}
      </View>
    </ScrollView>
  );
}

// ── 3-5 작업·계획 ──────────────────────────────────────────────────────────────

export function AyaanTasksScreen({ navigation }: P<'AyaanTasks'>) {
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [tool, setTool] = useState('');
  const [form, setForm] = useState({ projectKey: '', issueKey: '', prompt: '', tool: '', policy: '' });
  const [milestoneId, setMilestoneId] = useState('');
  const filters = { status: status || undefined, tool: tool || undefined };
  const tasks = useQuery({ queryKey: ['ayaan', 'tasks', filters], queryFn: () => getTasks(filters), refetchInterval: POLL_MS });
  const projects = useQuery({ queryKey: ['cira', 'projects'], queryFn: getProjects });
  const plans = useQuery({ queryKey: ['ayaan', 'plans'], queryFn: () => getPlans(), refetchInterval: POLL_MS });
  const milestones = useQuery({
    queryKey: ['ayaan', 'milestones', form.projectKey],
    queryFn: () => getMilestones(form.projectKey),
    enabled: !!form.projectKey,
  });
  const done = () => qc.invalidateQueries({ queryKey: ['ayaan'] });

  const create = useMutation({
    mutationFn: async () => {
      const body = toCreateBody(form);
      if (typeof body === 'string') throw new Error(body);
      return createTask(body);
    },
    onSuccess: (t) => (done(), setForm((f) => ({ ...f, issueKey: '', prompt: '' })), navigation.navigate('AyaanTaskDetail', { id: t.id })),
    onError: (e) => Alert.alert('실패', e instanceof Error && !('response' in e) ? e.message : ayaanError(e, '작업을 등록하지 못했습니다.')),
  });
  const runPlan = useMutation({ mutationFn: () => createPlan(form.projectKey, milestoneId), onSuccess: done, onError: fail('계획을 실행하지 못했습니다.') });
  const planAction = useMutation({
    mutationFn: (a: { id: string; resume: boolean }) => (a.resume ? resumePlan(a.id) : cancelPlan(a.id)),
    onSuccess: done,
    onError: fail('요청에 실패했습니다.'),
  });
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <View style={ui.card}>
        <Text style={ui.h2}>새 작업 · 계획 실행</Text>
        <Text style={ui.muted}>프로젝트</Text>
        <View style={ui.row}>
          {projects.data?.map((p) => <Chip key={p.id} label={p.key} on={form.projectKey === p.key} onPress={() => set('projectKey')(p.key)} />)}
        </View>
        <TextInput style={[ui.input, ui.mono]} placeholder="이슈 키 (예: DMOBILE-12) — 비우면 프롬프트로" autoCapitalize="characters"
          value={form.issueKey} onChangeText={set('issueKey')} accessibilityLabel="이슈 키" />
        <TextInput style={[ui.input, { minHeight: 60 }]} placeholder="프롬프트" multiline value={form.prompt} onChangeText={set('prompt')} accessibilityLabel="프롬프트" />
        <View style={ui.row}>
          <Chip label="기본 Tool" on={form.tool === ''} onPress={() => set('tool')('')} />
          {TOOLS.map((t) => <Chip key={t} label={t} on={form.tool === t} onPress={() => set('tool')(t)} />)}
        </View>
        <Button title="작업 등록" onPress={() => create.mutate()} busy={create.isPending} />
        {form.projectKey !== '' && (
          <>
            <Text style={ui.muted}>마일스톤 계획 실행</Text>
            <View style={ui.row}>
              {milestones.data?.map((m) => <Chip key={m.id} label={m.name} on={milestoneId === m.id} onPress={() => setMilestoneId(m.id)} />)}
              {milestones.data?.length === 0 && <Text style={ui.muted}>마일스톤 없음</Text>}
            </View>
            <Button title="계획 실행" variant="secondary" disabled={!milestoneId} busy={runPlan.isPending} onPress={() => runPlan.mutate()} />
          </>
        )}
      </View>

      {(plans.data?.length ?? 0) > 0 && (
        <View style={ui.card}>
          <Text style={ui.h2}>계획</Text>
          {plans.data!.map((p) => (
            <View key={p.id} style={{ gap: 4, paddingVertical: 6 }}>
              <Text style={ui.text}>{p.projectKey} · {p.milestoneKey}</Text>
              <Text style={ui.muted}>{planStageLabel(p)}{p.currentIssueKey ? ` · ${p.currentIssueKey}` : ''}</Text>
              {p.lastError && <Text style={ui.error}>{p.lastError}</Text>}
              <View style={ui.row}>
                {p.stage === 'HALTED' && <Chip label="재개" on={false} onPress={() => planAction.mutate({ id: p.id, resume: true })} />}
                {!['DONE', 'HALTED', 'CANCELLED'].includes(p.stage) && (
                  <Chip label="취소" on={false} onPress={() => planAction.mutate({ id: p.id, resume: false })} />
                )}
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={ui.row}>
        <Chip label="전체" on={status === ''} onPress={() => setStatus('')} />
        {TASK_STATUSES.map((s) => <Chip key={s} label={s} on={status === s} onPress={() => setStatus(s)} />)}
      </View>
      <View style={ui.row}>
        <Chip label="모든 Tool" on={tool === ''} onPress={() => setTool('')} />
        {TOOLS.map((t) => <Chip key={t} label={t} on={tool === t} onPress={() => setTool(t)} />)}
      </View>
      <View style={ui.card}>
        {tasks.isLoading && <ActivityIndicator />}
        {tasks.data?.length === 0 && <Text style={ui.muted}>작업이 없습니다.</Text>}
        {tasks.data?.map((t) => <TaskRow key={t.id} t={t} onPress={() => navigation.navigate('AyaanTaskDetail', { id: t.id })} />)}
      </View>
    </ScrollView>
  );
}

export function AyaanTaskDetailScreen({ route }: P<'AyaanTaskDetail'>) {
  const qc = useQueryClient();
  const { id } = route.params;
  // 실행 중이면 로그 꼬리를 5초마다 (서버가 스트림 대신 logTail 을 준다)
  const task = useQuery({
    queryKey: ['ayaan', 'task', id],
    queryFn: () => getTask(id),
    refetchInterval: (q) => (q.state.data?.status === 'RUNNING' ? 5000 : POLL_MS),
  });
  const act = useMutation({
    mutationFn: (a: 'resume' | 'cancel' | 'clean'): Promise<unknown> => (a === 'resume' ? resumeTask(id) : a === 'cancel' ? cancelTask(id) : cleanTaskWorkspace(id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ayaan'] }),
    onError: (e) => Alert.alert('실패', cleanError(e)),
  });

  if (task.isLoading) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!task.data) return <Text style={[ui.error, { padding: 16 }]}>{ayaanError(task.error, '작업을 불러오지 못했습니다.')}</Text>;
  const t = task.data;
  const tt = t.tokenTotals;

  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <View style={ui.card}>
        <View style={ui.between}>
          <Text style={ui.h2}>{t.issueKey ?? '프롬프트 작업'}</Text>
          <StatusText s={t.status} />
        </View>
        {t.prompt && <Text style={ui.text}>{t.prompt}</Text>}
        <Text style={ui.muted}>{t.toolCd} · {t.projectKey ?? '-'} · 시작 {fmtTime(t.startedAt)} · 종료 {fmtTime(t.finishedAt)}</Text>
        {t.pauseReason && <Text style={{ color: colors.warn }}>중단: {t.pauseReason} (재개 {fmtTime(t.resumeAt)})</Text>}
        {t.failReason && <Text style={ui.error}>{t.failReason}</Text>}
        {t.resultSummary && <Text style={ui.text}>{t.resultSummary}</Text>}
        <View style={ui.row}>
          {(t.status === 'PAUSED' || t.status === 'FAILED') && <Button title="재개" onPress={() => act.mutate('resume')} busy={act.isPending} />}
          {(t.status === 'RUNNING' || t.status === 'QUEUED' || t.status === 'PAUSED') && (
            <Button title="취소" variant="danger" onPress={() => act.mutate('cancel')} busy={act.isPending} />
          )}
          {canCleanWorkspace(t.status) && <Button title="작업공간 정리" variant="secondary" onPress={() => act.mutate('clean')} busy={act.isPending} />}
        </View>
      </View>
      <View style={ui.card}>
        <Text style={ui.h2}>토큰</Text>
        <Text style={ui.text}>입력 {fmtNum(tt.input)} · 출력 {fmtNum(tt.output)} · 캐시 {fmtNum(tt.cacheRead)}/{fmtNum(tt.cacheWrite)} · ${tt.costUsd.toFixed(2)}</Text>
        {t.runs.map((r) => (
          <Text key={r.id} style={ui.muted}>#{r.runSeq} {r.toolCd} {r.outcome ?? '-'} · {fmtNum(r.inputTokens + r.outputTokens)} tok · {fmtTime(r.startedAt)}</Text>
        ))}
      </View>
      <View style={ui.card}>
        <Text style={ui.h2}>로그</Text>
        <Text style={[ui.mono, { fontSize: 11, color: '#334155' }]} selectable>{t.logTail || '(로그 없음)'}</Text>
      </View>
    </ScrollView>
  );
}

// ── 3-5 설정 · 셋업 ────────────────────────────────────────────────────────────

/** 전역 정책(config 키·값) + Tool 켜기/모델. ponytail: 작업공간·저장소 편집은 웹 기준정보에서 (폰에서 git URL 편집은 드묾) */
export function AyaanSettingsScreen() {
  const qc = useQueryClient();
  const config = useQuery({ queryKey: ['ayaan', 'config'], queryFn: getConfig });
  const tools = useQuery({ queryKey: ['ayaan', 'tools'], queryFn: getTools });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () => putConfig({ ...config.data, ...edits }),
    onSuccess: (d) => (qc.setQueryData(['ayaan', 'config'], d), setEdits({}), Alert.alert('저장되었습니다.')),
    onError: fail('저장하지 못했습니다.'), // 422 필드 오류는 ayaanError 가 "키: 사유" 로 풀어 준다
  });
  const tool = useMutation({
    mutationFn: (t: NonNullable<typeof tools.data>[number]) => putTool(t.toolCd, t),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ayaan', 'tools'] }),
    onError: fail('Tool 을 저장하지 못했습니다.'),
  });

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <View style={ui.card}>
        <Text style={ui.h2}>Tool</Text>
        {tools.data?.map((t) => (
          <View key={t.toolCd} style={ui.between}>
            <View style={{ flex: 1 }}>
              <Text style={ui.text}>{t.toolCd}</Text>
              <Text style={ui.muted}>{t.authMode} · {t.model ?? '기본 모델'} · 동시 {t.maxConcurrency}</Text>
            </View>
            <Switch value={t.enabled} onValueChange={(v) => tool.mutate({ ...t, enabled: v })} accessibilityLabel={`${t.toolCd} 사용`} />
          </View>
        ))}
      </View>
      <View style={ui.card}>
        <Text style={ui.h2}>전역 정책</Text>
        {config.isLoading && <ActivityIndicator />}
        {Object.entries(config.data ?? {}).map(([k, v]) => (
          <View key={k} style={{ gap: 4 }}>
            <Text style={[ui.muted, ui.mono]}>{k}</Text>
            <TextInput style={ui.input} value={edits[k] ?? v} autoCapitalize="none" onChangeText={(x) => setEdits((e) => ({ ...e, [k]: x }))} accessibilityLabel={k} />
          </View>
        ))}
        <Button title="저장" onPress={() => save.mutate()} disabled={Object.keys(edits).length === 0} busy={save.isPending} />
      </View>
    </ScrollView>
  );
}

export function AyaanSetupScreen() {
  const check = useQuery({ queryKey: ['ayaan', 'setup'], queryFn: getSetupCheck });
  const plugins = useQuery({ queryKey: ['ayaan', 'plugins'], queryFn: getPlugins });
  const notify = useMutation({ mutationFn: sendTestNotify, onSuccess: (ok) => Alert.alert('테스트 알림', ok ? '전송했습니다.' : '전송하지 못했습니다.'), onError: fail('실패') });
  const sync = useMutation({
    mutationFn: syncPlugins,
    onSuccess: (r) => (plugins.refetch(), Alert.alert('플러그인', r.map((p) => `${p.ok ? '✓' : '✗'} ${p.plugin} ${p.detail}`).join('\n'))),
    onError: fail('플러그인 설치에 실패했습니다.'),
  });

  return (
    <ScrollView contentContainerStyle={ui.screen}
      refreshControl={<RefreshControl refreshing={check.isRefetching} onRefresh={() => { void check.refetch(); }} />}>
      <Text style={ui.muted}>명령은 MacBook 터미널에서 실행합니다. 길게 눌러 복사하세요. 아래로 당기면 다시 점검합니다.</Text>
      {SETUP_STEPS.map((s) => {
        const result = check.data?.find((c) => c.step === s.step);
        return (
          <View key={s.step} style={ui.card}>
            <View style={ui.between}>
              <Text style={ui.h2}>{s.step}. {s.title}</Text>
              <Text style={{ fontWeight: '700', color: result ? (result.ok ? '#16a34a' : colors.danger) : colors.sub }}>
                {result ? (result.ok ? '✓' : '✗') : '…'}
              </Text>
            </View>
            <Text style={ui.text}>{s.why}</Text>
            <Text style={ui.muted}>{s.todo}</Text>
            {s.commands.map((c, i) => (
              <Text key={i} selectable style={[ui.mono, { fontSize: 12, backgroundColor: colors.bg, padding: 8, borderRadius: 6 }]}>{c.trim()}</Text>
            ))}
            {result?.items.map((it) => (
              <Text key={it.name} style={[ui.muted, !it.ok && { color: colors.danger }]}>{it.ok ? '✓' : '✗'} {it.name}: {it.detail}</Text>
            ))}
          </View>
        );
      })}
      <View style={ui.card}>
        <Text style={ui.h2}>알림 · 플러그인</Text>
        <View style={ui.row}>
          <Button title="테스트 알림" variant="secondary" onPress={() => notify.mutate()} busy={notify.isPending} />
          <Button title="Claude 플러그인 설치" variant="secondary" onPress={() => sync.mutate()} busy={sync.isPending} />
        </View>
        <Text selectable style={[ui.mono, { fontSize: 11 }]}>{plugins.data ?? ''}</Text>
      </View>
    </ScrollView>
  );
}
