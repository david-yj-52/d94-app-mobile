import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { errorMessage } from '../../shared/api';
import { Button, Chip, colors, ui } from '../../shared/ui';
import type { RootStackParamList } from '../../navigation';
import { createMetric, getMetrics, getMetricTemplates, previewFormula } from './api';
import { FormulaEditor } from './FormulaEditor';
import { formatValue, parseInput, type InputField, type MetricRequest } from './logic';

export const LM = ['life-metric'] as const;

/** 대시보드: 지표 카드 + 새 지표 */
export function LifeMetricScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'LifeMetric'>) {
  const metrics = useQuery({ queryKey: [...LM, 'metrics'], queryFn: getMetrics });

  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Button title="+ 새 지표" onPress={() => navigation.navigate('MetricCreate')} />
      {metrics.isLoading && <ActivityIndicator />}
      {metrics.error && <Text style={ui.error}>{errorMessage(metrics.error)}</Text>}
      {metrics.data?.length === 0 && <Text style={ui.muted}>아직 지표가 없습니다.</Text>}
      <View style={ui.row}>
        {metrics.data?.map((m) => (
          <Pressable key={m.id} style={[ui.card, { width: '47%', flexGrow: 1 }]} accessibilityRole="button"
            onPress={() => navigation.navigate('MetricDetail', { id: m.id, name: m.name })}>
            <Text style={ui.h2} numberOfLines={1}>{m.name}</Text>
            <Text style={[ui.muted, ui.mono]}>@{m.code}</Text>
            {m.error ? (
              <Text style={{ color: colors.warn, fontSize: 13 }} numberOfLines={2}>{m.error}</Text>
            ) : (
              <Text style={{ fontSize: 22, fontWeight: '700', color: colors.text }}>
                {formatValue(m.value)} <Text style={ui.muted}>{m.outputUnit ?? ''}</Text>
              </Text>
            )}
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const EMPTY_FIELD: InputField = { key: '', label: '', type: 'NUMBER', mode: 'BASELINE' };

/** 새 지표: 템플릿 / 커스텀 수식 */
export function MetricCreateScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'MetricCreate'>) {
  const qc = useQueryClient();
  const templates = useQuery({ queryKey: [...LM, 'templates'], queryFn: getMetricTemplates });
  const metrics = useQuery({ queryKey: [...LM, 'metrics'], queryFn: getMetrics });

  const [mode, setMode] = useState<'template' | 'custom'>('template');
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [fields, setFields] = useState<InputField[]>([]);
  const [formula, setFormula] = useState('');
  const [unit, setUnit] = useState('');
  const [sample, setSample] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<string>('');

  // 수식 미리보기 (400ms 디바운스). 기준값은 sample, @code 는 내 지표, 로그 집계는 0
  useEffect(() => {
    if (mode !== 'custom' || !formula.trim()) return setPreview('');
    const inputs = Object.fromEntries(
      Object.entries(sample).map(([k, v]) => [k, parseInput(v)]).filter(([, v]) => v !== null),
    ) as Record<string, number | string>;
    const t = setTimeout(() => {
      previewFormula(formula, inputs)
        .then((r) => setPreview(r.error ? `⚠ ${r.error}` : `= ${formatValue(r.value)} ${r.unit ?? unit}`))
        .catch((e) => setPreview(`⚠ ${errorMessage(e)}`));
    }, 400);
    return () => clearTimeout(t);
  }, [mode, formula, sample, unit]);

  const create = useMutation({
    mutationFn: (req: MetricRequest) => createMetric(req),
    onSuccess: (m) => {
      qc.invalidateQueries({ queryKey: LM });
      navigation.replace('MetricDetail', { id: m.id, name: m.name });
    },
  });

  const choose = (id: string) => {
    const t = templates.data?.find((x) => x.id === id);
    setTemplateId(id);
    if (t && !code) setCode(t.code);
    if (t && !name) setName(t.name);
  };

  const customize = () => {
    const t = templates.data?.find((x) => x.id === templateId);
    if (t) {
      setFields(t.inputSchema);
      setFormula(t.defaultFormula);
      setUnit(t.outputUnit ?? '');
    }
    setMode('custom');
  };

  const setField = (i: number, patch: Partial<InputField>) =>
    setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));

  const submit = () =>
    create.mutate(
      mode === 'template'
        ? { templateId, code, name }
        : { templateId, code, name, inputSchema: fields.filter((f) => f.key), formula, outputUnit: unit || null },
    );

  const canSubmit = !!code && !!name && (mode === 'template' ? !!templateId : !!formula.trim());

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <View style={ui.row}>
        <Chip label="템플릿" on={mode === 'template'} onPress={() => setMode('template')} />
        <Chip label="커스텀 수식" on={mode === 'custom'} onPress={customize} />
      </View>

      {mode === 'template' && (
        <View style={ui.card}>
          {templates.isLoading && <ActivityIndicator />}
          {templates.data?.map((t) => (
            <Pressable key={t.id} onPress={() => choose(t.id)} accessibilityRole="radio"
              accessibilityState={{ selected: templateId === t.id }}
              style={{ padding: 10, borderRadius: 8, backgroundColor: templateId === t.id ? '#eff6ff' : 'transparent' }}>
              <Text style={ui.text}>{t.name}</Text>
              <Text style={[ui.muted, ui.mono]}>@{t.code} · {t.defaultFormula}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <View style={ui.card}>
        <TextInput style={[ui.input, ui.mono]} placeholder="코드 (영문 소문자·숫자·_, 생성 후 변경 불가)" autoCapitalize="none"
          value={code} onChangeText={setCode} accessibilityLabel="코드" />
        <TextInput style={ui.input} placeholder="이름" value={name} onChangeText={setName} accessibilityLabel="이름" />
      </View>

      {mode === 'custom' && (
        <View style={ui.card}>
          <Text style={ui.h2}>입력 항목</Text>
          {fields.map((f, i) => (
            <View key={i} style={{ gap: 6, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.line }}>
              <View style={ui.row}>
                <TextInput style={[ui.input, ui.mono, { flex: 1 }]} placeholder="키" autoCapitalize="none" value={f.key}
                  onChangeText={(v) => setField(i, { key: v })} accessibilityLabel={`항목 ${i + 1} 키`} />
                <TextInput style={[ui.input, { flex: 1 }]} placeholder="라벨" value={f.label}
                  onChangeText={(v) => setField(i, { label: v })} accessibilityLabel={`항목 ${i + 1} 라벨`} />
              </View>
              <View style={ui.row}>
                <Chip label="기준값" on={f.mode === 'BASELINE'} onPress={() => setField(i, { mode: 'BASELINE' })} />
                <Chip label="기록" on={f.mode === 'LOG'} onPress={() => setField(i, { mode: 'LOG' })} />
                <Chip label="숫자" on={f.type === 'NUMBER'} onPress={() => setField(i, { type: 'NUMBER' })} />
                <Chip label="날짜" on={f.type === 'DATE'} onPress={() => setField(i, { type: 'DATE' })} />
                <TextInput style={[ui.input, { width: 70, paddingVertical: 6 }]} placeholder="단위" value={f.unit ?? ''}
                  onChangeText={(v) => setField(i, { unit: v })} accessibilityLabel={`항목 ${i + 1} 단위`} />
                <Pressable onPress={() => setFields((fs) => fs.filter((_, j) => j !== i))} hitSlop={8} accessibilityRole="button">
                  <Text style={ui.error}>삭제</Text>
                </Pressable>
              </View>
              {f.mode === 'BASELINE' && f.key !== '' && (
                <TextInput style={ui.input} placeholder={f.type === 'DATE' ? '미리보기용 값 (YYYY-MM-DD)' : '미리보기용 값'}
                  value={sample[f.key] ?? ''} onChangeText={(v) => setSample((s) => ({ ...s, [f.key]: v }))}
                  keyboardType={f.type === 'NUMBER' ? 'decimal-pad' : 'default'} />
              )}
            </View>
          ))}
          <Button title="+ 입력 항목" variant="secondary" onPress={() => setFields((fs) => [...fs, EMPTY_FIELD])} />

          <Text style={ui.h2}>수식</Text>
          <FormulaEditor value={formula} onChange={setFormula} codes={metrics.data?.map((m) => m.code) ?? []} />
          {preview !== '' && <Text style={[ui.text, ui.mono]}>{preview}</Text>}
          <TextInput style={ui.input} placeholder="결과 단위 (선택)" value={unit} onChangeText={setUnit} />
        </View>
      )}

      {create.error && <Text style={ui.error}>{errorMessage(create.error)}</Text>}
      <Button title="생성" onPress={submit} disabled={!canSubmit} busy={create.isPending} />
    </ScrollView>
  );
}
