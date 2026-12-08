import { StyleSheet, Text, View } from 'react-native';

export function BrandWordmark({ size = 48 }: { size?: number }) {
  return (
    <View style={[styles.wordmark, { gap: size / 5 }]}>
      <Text style={[styles.david, { fontSize: size }]}>David</Text>
      <Text style={[styles.ninetyFour, { fontSize: size }]}>94</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wordmark: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  david: {
    color: '#0f172a',
    fontWeight: '700',
    letterSpacing: -2,
  },
  ninetyFour: {
    color: '#2563eb',
    fontWeight: '800',
    letterSpacing: -2,
  },
});
