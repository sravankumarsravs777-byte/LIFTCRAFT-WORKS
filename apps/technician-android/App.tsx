import React from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { LCW_BRAND } from '@lcw/shared';

function App(): React.JSX.Element {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <SafeAreaView style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.eyebrow}>{LCW_BRAND.SHORT_NAME} TECHNICIAN</Text>
          <Text style={styles.title}>{LCW_BRAND.COMPANY_NAME}</Text>
          <Text style={styles.subtitle}>
            Offline-First Android Field Application Workspace
          </Text>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: LCW_BRAND.COLORS.LIGHT_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    backgroundColor: LCW_BRAND.COLORS.WHITE,
    borderRadius: 12,
    padding: 24,
    borderWidth: 1,
    borderColor: LCW_BRAND.COLORS.BORDER_SUBTLE,
    alignItems: 'center',
  },
  eyebrow: {
    color: LCW_BRAND.COLORS.SECONDARY_BLUE,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  title: {
    color: LCW_BRAND.COLORS.PRIMARY_NAVY,
    fontSize: 22,
    fontWeight: '700',
    marginTop: 8,
    textAlign: 'center',
  },
  subtitle: {
    color: LCW_BRAND.COLORS.TEXT_BODY,
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
  },
});

export default App;
