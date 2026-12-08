import { useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { callInterfaceTest, getItems, sendPumpCommand } from './api';
import { ACTIONS, buildBody, createdIdOf, infraNote, type CallResult, type Form, type InterfaceTestItem, type Method } from './logic';

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });
const MAX_LOGS = 50;
const STATUS_OPTIONS = ['', 'NEW', 'IN_PROGRESS', 'DONE'];
const EMPTY: Form = { itemId: '', name: '', content: '', status: '' };
const MUTATING: Method[] = ['POST', 'PUT', 'PATCH', 'DELETE'];

export function InterfaceTestScreen() {
  const qc = useQueryClient();
  const [form, setForm] = useState<Form>(EMPTY);
  const [logs, setLogs] = useState<CallResult[]>([]);
  const set = (key: keyof Form) => (v: string) => setForm((f) => ({ ...f, [key]: v }));

  const items = useQuery({ queryKey: ['interface-tests'], queryFn: getItems });

  const call = useMutation({
    mutationFn: (a: (typeof ACTIONS)[number]) =>
      callInterfaceTest(a.method, a.needsId ? form.itemId.trim() : undefined, buildBody(a.method, form)),
    onSuccess: (r) => {
      setLogs((prev) => [r, ...prev].slice(0, MAX_LOGS));
      const ok = r.status >= 200 && r.status < 300;
      if (ok && MUTATING.includes(r.method)) qc.invalidateQueries({ queryKey: ['interface-tests'] });
      const created = r.method === 'POST' ? createdIdOf(r) : undefined;
      if (created) setForm((f) => ({ ...f, itemId: created }));
      if (r.method === 'DELETE' && r.status === 204) setForm((f) => ({ ...f, itemId: '' }));
      if (r.status === 0 || r.status >= 500) Alert.alert('호출 실패', `${r.method} ${r.path} (${r.status || '응답 없음'})`);
    },
  });

  const pump = useMutation({
    mutationFn: sendPumpCommand,
    onSuccess: (_, action) =>
      Alert.alert('PUMP1', `${action} 명령을 MQTT 브로커에 전달했습니다. 실제 동작 확인 응답은 없습니다.`),
    onError: (e, action) => {
      const status = axios.isAxiosError(e) ? e.response?.status : undefined;
      Alert.alert('PUMP1', status === 403 ? 'ADMIN 권한이 필요합니다.' : `${action} 전송 실패 (${status ?? '응답 없음'})`);
    },
  });

  const select = (it: InterfaceTestItem) =>
    setForm({ itemId: it.id, name: it.name, content: it.content ?? '', status: it.status });

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.route}>Mobile App → AP-01(UMD) → delap(d94-query) → DB</Text>

      {/* 요청 */}
      <View style={styles.card}>
        <Text style={styles.h2}>요청</Text>
        <TextInput style={[styles.input, styles.mono]} placeholder="대상 ID (목록에서 선택하거나 직접 입력)"
          autoCapitalize="none" value={form.itemId} onChangeText={set('itemId')} accessibilityLabel="대상 ID" />
        <TextInput style={styles.input} placeholder="name (POST·PUT 필수)" value={form.name}
          onChangeText={set('name')} accessibilityLabel="name" />
        <View style={styles.row}>
          {STATUS_OPTIONS.map((s) => (
            <Pressable key={s} onPress={() => set('status')(s)} accessibilityRole="radio"
              accessibilityState={{ selected: form.status === s }}
              style={[styles.chip, form.status === s && styles.chipOn]}>
              <Text style={[styles.chipText, form.status === s && styles.chipTextOn]}>{s || '(보내지 않음)'}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput style={[styles.input, { minHeight: 60 }]} placeholder="content" multiline value={form.content}
          onChangeText={set('content')} accessibilityLabel="content" />
        <View style={styles.row}>
          {ACTIONS.map((a) => {
            const disabled = call.isPending || (a.needsId && !form.itemId.trim());
            return (
              <Pressable key={`${a.method}-${a.label}`} disabled={disabled} onPress={() => call.mutate(a)}
                accessibilityRole="button" accessibilityLabel={`${a.method} ${a.label}`}
                style={[styles.action, disabled && styles.disabled]}>
                <Text style={styles.method}>{a.method}</Text>
                <Text style={styles.actionLabel}>{a.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* 호출 기록 */}
      <View style={styles.card}>
        <View style={styles.between}>
          <Text style={styles.h2}>호출 기록 ({logs.length})</Text>
          {logs.length > 0 && <Pressable onPress={() => setLogs([])} hitSlop={8}><Text style={styles.link}>지우기</Text></Pressable>}
        </View>
        {logs.length === 0 && <Text style={styles.muted}>버튼을 누르면 결과가 여기에 쌓입니다.</Text>}
        {logs.map((l) => <LogRow key={l.id} log={l} />)}
      </View>

      {/* PUMP1 */}
      <View style={styles.card}>
        <Text style={styles.h2}>PUMP1 제어 (ADMIN)</Text>
        <View style={styles.row}>
          {(['ON', 'OFF'] as const).map((a) => (
            <Pressable key={a} disabled={pump.isPending} onPress={() => pump.mutate(a)} accessibilityRole="button"
              style={[styles.pump, a === 'ON' ? styles.pumpOn : styles.pumpOff, pump.isPending && styles.disabled]}>
              <Text style={styles.pumpText}>{a}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* DB 목록 */}
      <View style={styles.card}>
        <View style={styles.between}>
          <Text style={styles.h2}>DB 데이터 ({items.data?.length ?? 0})</Text>
          <Pressable onPress={() => items.refetch()} hitSlop={8}><Text style={styles.link}>새로고침</Text></Pressable>
        </View>
        {items.isLoading && <ActivityIndicator />}
        {items.error && (
          <Text style={styles.error}>
            목록 조회 실패 ({axios.isAxiosError(items.error) ? items.error.response?.status ?? '응답 없음' : items.error.message})
          </Text>
        )}
        {items.data?.map((it) => (
          <Pressable key={it.id} onPress={() => select(it)} accessibilityRole="button"
            style={[styles.item, form.itemId === it.id && styles.itemOn]}>
            <Text style={styles.itemName} numberOfLines={1}>{it.name}</Text>
            <Text style={styles.muted} numberOfLines={1}>{it.status} · {it.lastEvent}</Text>
            <Text style={[styles.muted, styles.mono]} numberOfLines={1}>{it.id}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

function LogRow({ log }: { log: CallResult }) {
  const [open, setOpen] = useState(false);
  const ok = log.status >= 200 && log.status < 300;
  const note = infraNote(log.status);
  return (
    <Pressable onPress={() => setOpen((o) => !o)} style={styles.log} accessibilityRole="button"
      accessibilityState={{ expanded: open }}>
      <View style={styles.between}>
        <Text style={styles.logTitle} numberOfLines={1}>{log.method} {log.path}</Text>
        <Text style={[styles.badge, ok ? styles.badgeOk : styles.badgeFail]}>{log.status || '—'}</Text>
      </View>
      <Text style={styles.muted}>{log.durationMs}ms{note ? ` · ${note}` : ''}</Text>
      {open && (
        <View style={{ gap: 4, marginTop: 6 }}>
          <Text style={[styles.muted, styles.mono]} selectable>X-Trace-Id: {log.traceId ?? '-'}</Text>
          {log.requestBody && <Text style={styles.json} selectable>요청 {JSON.stringify(log.requestBody, null, 2)}</Text>}
          <Text style={styles.json} selectable>
            응답 {log.responseBody === undefined ? '(본문 없음)' : JSON.stringify(log.responseBody, null, 2)}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, backgroundColor: '#f8fafc' },
  route: { color: '#64748b', fontSize: 12 },
  card: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', padding: 14, gap: 10 },
  h2: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  input: { borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  mono: { fontFamily: MONO },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  chip: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  chipOn: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  chipText: { fontSize: 12, color: '#334155' },
  chipTextOn: { color: '#fff' },
  action: { width: '48%', flexGrow: 1, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, padding: 10, gap: 2 },
  method: { fontSize: 11, fontWeight: '800', color: '#2563eb' },
  actionLabel: { fontSize: 14, fontWeight: '600', color: '#1e293b' },
  disabled: { opacity: 0.4 },
  link: { color: '#2563eb', fontSize: 13, fontWeight: '600' },
  muted: { color: '#64748b', fontSize: 12 },
  error: { color: '#dc2626', fontSize: 13 },
  log: { borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 8 },
  logTitle: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: '#1e293b' },
  badge: { fontSize: 12, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  badgeOk: { backgroundColor: '#dcfce7', color: '#166534' },
  badgeFail: { backgroundColor: '#fee2e2', color: '#991b1b' },
  json: { fontFamily: MONO, fontSize: 11, color: '#334155', backgroundColor: '#f8fafc', padding: 8, borderRadius: 6 },
  pump: { flex: 1, paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  pumpOn: { backgroundColor: '#16a34a' },
  pumpOff: { backgroundColor: '#475569' },
  pumpText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  item: { borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingVertical: 8, paddingHorizontal: 6, borderRadius: 6, gap: 2 },
  itemOn: { backgroundColor: '#eff6ff' },
  itemName: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
});
