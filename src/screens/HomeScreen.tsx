import { StyleSheet, Text, View } from 'react-native';
import { BrandWordmark } from '../components/brand/BrandWordmark';

export function HomeScreen() {
  return (
    <View style={styles.container}>
      <View style={styles.brand}>
        <BrandWordmark />
        <Text style={styles.caption}>Mobile</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8fafc',
    padding: 24,
  },
  brand: {
    alignItems: 'center',
    gap: 12,
  },
  caption: {
    color: '#64748b',
    fontSize: 13,
    letterSpacing: 3,
    textTransform: 'uppercase',
  },
});
