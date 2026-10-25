import { StyleSheet, Text, View } from 'react-native';

export function BrandWordmark() {
  return (
    <View style={styles.wordmark}>
      <Text style={styles.david}>David</Text>
      <Text style={styles.ninetyFour}>94</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wordmark: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  david: {
    color: '#0f172a',
    fontSize: 48,
    fontWeight: '700',
    letterSpacing: -2,
  },
  ninetyFour: {
    color: '#2563eb',
    fontSize: 48,
    fontWeight: '800',
    letterSpacing: -2,
  },
});
