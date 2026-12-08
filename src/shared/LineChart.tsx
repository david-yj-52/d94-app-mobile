import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

export interface Point {
  label: string;
  value: number;
}

const H = 160;
const PAD = 8;

/** 최소 꺾은선 차트 (Life Metric 추이, 이후 CIRA 리포트). 축 눈금 대신 최소·최대·처음·끝 라벨만 */
// ponytail: 다중 시리즈·툴팁이 필요해지면 그때 라이브러리(victory-native 등)를 검토
export function LineChart({ points, color = '#2563eb' }: { points: Point[]; color?: string }) {
  const [width, setWidth] = useState(0);
  if (points.length < 2) return null;

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => PAD + (i * (width - PAD * 2)) / (points.length - 1);
  const y = (v: number) => PAD + (H - PAD * 2) * (1 - (v - min) / span);
  const coords = points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ');

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityLabel={`추이 차트, 최소 ${min}, 최대 ${max}`}>
      <View style={styles.row}>
        <Text style={styles.axis}>최대 {max}</Text>
        <Text style={styles.axis}>최소 {min}</Text>
      </View>
      {width > 0 && (
        <Svg width={width} height={H}>
          <Line x1={PAD} y1={H - PAD} x2={width - PAD} y2={H - PAD} stroke="#e2e8f0" />
          <Polyline points={coords} fill="none" stroke={color} strokeWidth={2} />
          {points.map((p, i) => (
            <Circle key={i} cx={x(i)} cy={y(p.value)} r={3} fill={color} />
          ))}
        </Svg>
      )}
      <View style={styles.row}>
        <Text style={styles.axis}>{points[0].label}</Text>
        <Text style={styles.axis}>{points[points.length - 1].label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  axis: { fontSize: 11, color: '#94a3b8' },
});
