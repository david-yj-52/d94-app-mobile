import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { errorMessage } from '../../shared/api';
import { LineChart } from '../../shared/LineChart';
import { Button, Chip, colors, ui } from '../../shared/ui';
import type { RootStackParamList } from '../../navigation';
import { addMetricLog, deleteMetric, deleteMetricLog, getMetric, getMetricLogs, getMetrics, putMetricInputs, updateMetric } from './api';
import { FormulaEditor } from './FormulaEditor';
import { LM } from './LifeMetricScreen';
import { formatValue, parseInput, seriesOf, type Metric, type MetricLog } from './logic';

const onError = (e: unknown) => Alert.alert('실패', errorMessage(e));

export function MetricDetailScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'MetricDetail'>) {
  const { id } = route.params;
  const qc = useQueryClient();
  // 지표끼리 @code 로 참조하므로 어떤 변경이든 life-metric 전체를 다시 읽는다
  const invalidate = () => qc.invalidateQueries({ queryKey: LM });

  const metric = useQuery({ queryKey: [...LM, 'metric', id], queryFn: () => getMetric(id) });
  const logs = useQuery({ queryKey: [...LM, 'logs', id], queryFn: () => getMetricLogs(id) });
  const codes = useQuery({ queryKey: [...LM, 'metrics'], queryFn: getMetrics, select: (ms) => ms.map((m) => m.code) });

  const [tab, setTab] = useState<'baseline' | 'logs'>('baseline');
  const [formula, setFormula] = useState<string | null>(null); // null = 보기 모드

  const update = useMutation({ mutationFn: (f: string) => updateMetric(id, { formula: f }), onSuccess: () => (setFormula(null), invalidate()), onError });
  const remove = useMutation({ mutationFn: () => deleteMetric(id), onSuccess: () => (invalidate(), navigation.goBack()), onError });

  if (metric.isLoading) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!metric.data) return <Text style={[ui.error, { padding: 16 }]}>{errorMessage(metric.error)}</Text>;
  const m = metric.data;

  const confirmDelete = () =>
    Alert.alert('지표 삭제', `‘${m.name}’과 기준값·기록이 모두 지워집니다. @${m.code} 를 참조하던 지표는 계산할 수 없게 됩니다.`, [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => remove.mutate() },
    ]);

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <View style={ui.card}>
        <Text style={[ui.muted, ui.mono]}>@{m.code}</Text>
        {m.error ? (
          <Text style={{ color: colors.warn }}>{m.error}</Text>
        ) : (
          <Text style={{ fontSize: 30, fontWeight: '700', color: colors.text }}>
            {formatValue(m.value)} <Text style={ui.muted}>{m.outputUnit ?? ''}</Text>
          </Text>
        )}
        {formula === null ? (
          <Pressable onPress={() => setFormula(m.formula)} accessibilityRole="button" accessibilityHint="수식 편집">
            <Text style={[ui.text, ui.mono]}>{m.formula}</Text>
            <Text style={ui.link}>수식 편집</Text>
          </Pressable>
        ) : (
          <>
            <FormulaEditor value={formula} onChange={setFormula} codes={codes.data ?? []} />
            <View style={ui.row}>
              <Button title="저장" onPress={() => update.mutate(formula)} busy={update.isPending} />
              <Button title="취소" variant="secondary" onPress={() => setFormula(null)} />
            </View>
          </>
        )}
        <Pressable onPress={confirmDelete} accessibilityRole="button" hitSlop={8}>
          <Text style={ui.error}>지표 삭제</Text>
        </Pressable>
      </View>

      <View style={ui.row}>
        <Chip label="기준값" on={tab === 'baseline'} onPress={() => setTab('baseline')} />
        <Chip label="기록·추이" on={tab === 'logs'} onPress={() => setTab('logs')} />
      </View>

      {tab === 'baseline' ? (
        <Baseline key={m.modifiedAt} metric={m} onSaved={invalidate} />
      ) : (
        <Logs metric={m} logs={logs.data ?? []} onChanged={invalidate} />
      )}
    </ScrollView>
  );
}

/** BASELINE 항목 + 스키마 밖 저장값. 빈 칸 = 삭제 */
function Baseline({ metric, onSaved }: { metric: Metric; onSaved: () => void }) {
  const fields = metric.inputSchema.filter((f) => f.mode === 'BASELINE');
  const extra = Object.keys(metric.inputs).filter((k) => !fields.some((f) => f.key === k));
  const rows = [...fields, ...extra.map((key) => ({ key, label: key, type: 'NUMBER' as const, unit: '' }))];
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.key, metric.inputs[r.key] == null ? '' : String(metric.inputs[r.key])])),
  );
  const save = useMutation({
    mutationFn: () => putMetricInputs(metric.id, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, parseInput(v)]))),
    onSuccess: () => (Alert.alert('저장되었습니다.'), onSaved()),
    onError,
  });

  if (rows.length === 0) return <Text style={ui.muted}>기준값 항목이 없습니다.</Text>;
  return (
    <View style={ui.card}>
      {rows.map((r) => (
        <View key={r.key} style={{ gap: 4 }}>
          <Text style={ui.muted}>{r.label} {r.unit ? `(${r.unit})` : ''}</Text>
          {/* ponytail: 날짜는 YYYY-MM-DD 텍스트. 오입력이 잦으면 @react-native-community/datetimepicker */}
          <TextInput style={ui.input} value={values[r.key]} placeholder={r.type === 'DATE' ? 'YYYY-MM-DD' : '숫자'}
            keyboardType={r.type === 'NUMBER' ? 'decimal-pad' : 'numbers-and-punctuation'}
            onChangeText={(v) => setValues((s) => ({ ...s, [r.key]: v }))} accessibilityLabel={r.label} />
        </View>
      ))}
      <Button title="저장" onPress={() => save.mutate()} busy={save.isPending} />
    </View>
  );
}

/** 빠른 기록 + 선택 키 추이(2건 이상) + 최근 기록 삭제 */
function Logs({ metric, logs, onChanged }: { metric: Metric; logs: MetricLog[]; onChanged: () => void }) {
  const keys = [...new Set([...metric.inputSchema.filter((f) => f.mode === 'LOG').map((f) => f.key), ...logs.map((l) => l.inputKey)])];
  const [key, setKey] = useState(keys[0] ?? '');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');

  const add = useMutation({
    mutationFn: () => addMetricLog(metric.id, { inputKey: key, value: Number(value), note: note || undefined }),
    onSuccess: () => (setValue(''), setNote(''), onChanged()),
    onError,
  });
  const del = useMutation({ mutationFn: (logId: number) => deleteMetricLog(metric.id, logId), onSuccess: onChanged, onError });
  const series = seriesOf(logs, key);
  const valid = key.trim() !== '' && value.trim() !== '' && !isNaN(Number(value));

  return (
    <>
      <View style={ui.card}>
        <View style={ui.row}>
          {keys.map((k) => <Chip key={k} label={k} on={key === k} onPress={() => setKey(k)} />)}
        </View>
        {keys.length === 0 && (
          <TextInput style={[ui.input, ui.mono]} placeholder="기록 키" autoCapitalize="none" value={key} onChangeText={setKey} />
        )}
        <View style={ui.row}>
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="값" keyboardType="decimal-pad" value={value}
            onChangeText={setValue} accessibilityLabel="값" />
          <TextInput style={[ui.input, { flex: 2 }]} placeholder="메모 (선택)" value={note} onChangeText={setNote}
            accessibilityLabel="메모" />
        </View>
        <Button title="기록" onPress={() => add.mutate()} disabled={!valid} busy={add.isPending} />
      </View>

      {series.length >= 2 && (
        <View style={ui.card}>
          <Text style={ui.h2}>{key} 추이</Text>
          <LineChart points={series} />
        </View>
      )}

      <View style={ui.card}>
        <Text style={ui.h2}>최근 기록</Text>
        {logs.length === 0 && <Text style={ui.muted}>기록이 없습니다.</Text>}
        {logs.slice(0, 50).map((l) => (
          <View key={l.id} style={ui.between}>
            <Text style={[ui.muted, { width: 110 }]}>{l.recordedAt.slice(0, 16).replace('T', ' ')}</Text>
            <Text style={[ui.text, { flex: 1 }]} numberOfLines={1}>
              <Text style={ui.mono}>{l.inputKey}</Text> {l.value}{l.note ? ` · ${l.note}` : ''}
            </Text>
            <Pressable onPress={() => del.mutate(l.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel="기록 삭제">
              <Text style={ui.error}>✕</Text>
            </Pressable>
          </View>
        ))}
      </View>
    </>
  );
}
