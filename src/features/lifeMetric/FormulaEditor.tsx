import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { ui } from '../../shared/ui';
import { FORMULA_HINT, insertRef, refQueryAt } from './logic';

/** 수식 입력 + 커서 앞 `@부분코드` 자동완성 (최대 8개) */
export function FormulaEditor({ value, onChange, codes }: { value: string; onChange: (v: string) => void; codes: string[] }) {
  const [caret, setCaret] = useState(value.length);
  const q = refQueryAt(value, caret);
  const suggestions = q === null ? [] : codes.filter((c) => c.startsWith(q)).slice(0, 8);

  return (
    <View style={{ gap: 6 }}>
      <TextInput
        style={[ui.input, ui.mono, { minHeight: 60 }]}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        value={value}
        onChangeText={onChange}
        onSelectionChange={(e) => setCaret(e.nativeEvent.selection.end)}
        accessibilityLabel="수식"
      />
      {suggestions.length > 0 && (
        <View style={ui.row} accessibilityRole="list">
          {suggestions.map((c) => (
            <Pressable key={c} style={ui.chip} accessibilityRole="button"
              onPress={() => {
                const r = insertRef(value, caret, c);
                onChange(r.text);
                setCaret(r.caret);
              }}>
              <Text style={ui.chipText}>@{c}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Text style={ui.muted}>{FORMULA_HINT}</Text>
    </View>
  );
}
