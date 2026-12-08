// /infra 모니터링 (d94-query InfraController, 조회 전용). ponytail: API·화면이 작아 한 파일 — 관리(ADMIN CRUD)가 붙으면 분리
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { api, errorMessage, type ApiResponse } from '../../shared/api';
import { LineChart } from '../../shared/LineChart';
import { Chip, colors, ui } from '../../shared/ui';
import type { RootStackParamList } from '../../navigation';

interface Node {
  nodeKey: string;
  name: string;
  nodeType: string | null;
  location: string | null;
  osInfo: string | null;
  cpuModel: string | null;
  cpuCores: number | null;
  memoryTotalMb: number | null;
  gpuModel: string | null;
  diskTotalGb: number | null;
  lastSeenAt: string | null;
}
interface Metric {
  collectedAt: string;
  cpuPct: number | null;
  memPct: number | null;
  diskPct: number | null;
  gpuUtilPct: number | null;
  loadAvg1m: number | null;
  uptimeSec: number | null;
}
interface NodeSummary {
  node: Node;
  latest: Metric | null;
  online: boolean;
  memFreeMb: number | null;
  gpuMemFreeMb: number | null;
}
interface Svc { id: number; name: string; kind: string | null; portsText: string | null; endpointUrl: string | null }
interface Proc { pid: number; procName: string; memRssMb: number | null; cpuPct: number | null }
interface NodeDetail { summary: NodeSummary; services: Svc[]; processes: Proc[] }

const BASE = '/v1/infra';
const getNodes = async () => (await api.get<ApiResponse<NodeSummary[]>>(`${BASE}/nodes`)).data.data;
const getNode = async (key: string) => (await api.get<ApiResponse<NodeDetail>>(`${BASE}/nodes/${encodeURIComponent(key)}`)).data.data;
const getSeries = async (key: string, range: string) =>
  (await api.get<ApiResponse<Metric[]>>(`${BASE}/nodes/${encodeURIComponent(key)}/metrics`, { params: { range } })).data.data;

const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v)}%`);
const REFRESH_MS = 60_000; // 에이전트 push 주기와 같다

function Meter({ label, value }: { label: string; value: number | null | undefined }) {
  const v = Math.max(0, Math.min(100, value ?? 0));
  const color = v >= 90 ? colors.danger : v >= 70 ? colors.warn : colors.brand;
  return (
    <View style={{ flex: 1, gap: 4 }} accessibilityLabel={`${label} ${pct(value)}`}>
      <Text style={ui.muted}>{label} {pct(value)}</Text>
      <View style={{ height: 6, backgroundColor: colors.line, borderRadius: 3 }}>
        <View style={{ width: `${v}%`, height: 6, backgroundColor: color, borderRadius: 3 }} />
      </View>
    </View>
  );
}

export function InfraScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Infra'>) {
  const nodes = useQuery({ queryKey: ['infra', 'nodes'], queryFn: getNodes, refetchInterval: REFRESH_MS });
  return (
    <ScrollView contentContainerStyle={ui.screen}
      refreshControl={<RefreshControl refreshing={nodes.isRefetching} onRefresh={() => { void nodes.refetch(); }} />}>
      {nodes.isLoading && <ActivityIndicator />}
      {nodes.error && <Text style={ui.error}>{errorMessage(nodes.error)}</Text>}
      {nodes.data?.map((s) => (
        <Pressable key={s.node.nodeKey} style={ui.card} accessibilityRole="button"
          onPress={() => navigation.navigate('InfraNode', { nodeKey: s.node.nodeKey, name: s.node.name })}>
          <View style={ui.between}>
            <Text style={ui.h2}>{s.node.name}</Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: s.online ? '#16a34a' : colors.sub }}>
              {s.online ? '● 온라인' : '○ 오프라인'}
            </Text>
          </View>
          <Text style={ui.muted}>{[s.node.nodeType, s.node.location].filter(Boolean).join(' · ') || s.node.nodeKey}</Text>
          <View style={ui.row}>
            <Meter label="CPU" value={s.latest?.cpuPct} />
            <Meter label="메모리" value={s.latest?.memPct} />
            <Meter label="디스크" value={s.latest?.diskPct} />
          </View>
          {s.latest?.gpuUtilPct != null && <Meter label="GPU" value={s.latest.gpuUtilPct} />}
        </Pressable>
      ))}
      {nodes.data?.length === 0 && <Text style={ui.muted}>등록된 노드가 없습니다.</Text>}
    </ScrollView>
  );
}

const RANGES = ['1h', '6h', '24h', '7d'];

export function InfraNodeScreen({ route }: NativeStackScreenProps<RootStackParamList, 'InfraNode'>) {
  const { nodeKey } = route.params;
  const [range, setRange] = useState('1h');
  const detail = useQuery({ queryKey: ['infra', 'node', nodeKey], queryFn: () => getNode(nodeKey), refetchInterval: REFRESH_MS });
  const series = useQuery({ queryKey: ['infra', 'series', nodeKey, range], queryFn: () => getSeries(nodeKey, range), refetchInterval: REFRESH_MS });

  if (detail.isLoading) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!detail.data) return <Text style={[ui.error, { padding: 16 }]}>{errorMessage(detail.error)}</Text>;
  const { summary: s, services, processes } = detail.data;
  const label = (m: Metric) => (range === '7d' ? m.collectedAt.slice(5, 10) : m.collectedAt.slice(11, 16));
  const line = (pick: (m: Metric) => number | null) =>
    (series.data ?? []).filter((m) => pick(m) != null).map((m) => ({ label: label(m), value: Math.round(pick(m)!) }));
  const n = s.node;

  return (
    <ScrollView contentContainerStyle={ui.screen}
      refreshControl={<RefreshControl refreshing={detail.isRefetching} onRefresh={() => { void (detail.refetch(), series.refetch()); }} />}>
      <View style={ui.card}>
        <Text style={ui.muted}>{s.online ? '● 온라인' : '○ 오프라인'} · 마지막 수신 {n.lastSeenAt?.slice(0, 16).replace('T', ' ') ?? '—'}</Text>
        <Text style={ui.text}>{n.osInfo ?? '—'}</Text>
        <Text style={ui.muted}>
          CPU {n.cpuModel ?? '—'}{n.cpuCores ? ` (${n.cpuCores}코어)` : ''} · 메모리 {n.memoryTotalMb ? `${Math.round(n.memoryTotalMb / 1024)}GB` : '—'}
          {s.memFreeMb != null ? ` (여유 ${Math.round(s.memFreeMb / 1024)}GB)` : ''} · 디스크 {n.diskTotalGb ?? '—'}GB
          {n.gpuModel ? ` · GPU ${n.gpuModel}` : ''}
        </Text>
        <View style={ui.row}>
          <Meter label="CPU" value={s.latest?.cpuPct} />
          <Meter label="메모리" value={s.latest?.memPct} />
          <Meter label="디스크" value={s.latest?.diskPct} />
        </View>
      </View>

      <View style={ui.row}>{RANGES.map((r) => <Chip key={r} label={r} on={range === r} onPress={() => setRange(r)} />)}</View>
      <View style={ui.card}>
        <Text style={ui.h2}>CPU %</Text>
        <LineChart points={line((m) => m.cpuPct)} />
        <Text style={ui.h2}>메모리 %</Text>
        <LineChart points={line((m) => m.memPct)} color="#7c3aed" />
        {series.data?.length === 0 && <Text style={ui.muted}>이 기간에 수집된 메트릭이 없습니다.</Text>}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>서비스 ({services.length})</Text>
        {services.map((v) => (
          <View key={v.id}>
            <Text style={ui.text}>{v.name} <Text style={ui.muted}>{v.kind ?? ''}</Text></Text>
            <Text style={ui.muted}>{[v.portsText, v.endpointUrl].filter(Boolean).join(' · ') || '—'}</Text>
          </View>
        ))}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>메모리 상위 프로세스</Text>
        {processes.map((p) => (
          <View key={p.pid} style={ui.between}>
            <Text style={[ui.text, { flex: 1 }]} numberOfLines={1}>{p.procName}</Text>
            <Text style={ui.muted}>{p.memRssMb != null ? `${Math.round(p.memRssMb)}MB` : '—'} · {pct(p.cpuPct)}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
