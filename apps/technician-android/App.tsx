import './src/i18n';
import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { colors } from './src/components/LcwUi';
import { LanguageProvider } from './src/i18n/language-context';
import { RootNavigator } from './src/navigation/RootNavigator';
import { TechnicianAuthProvider } from './src/services/auth-context';

function App(): React.JSX.Element {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <SafeAreaView
        style={{ flex: 1, backgroundColor: colors.PRIMARY_NAVY }}
        edges={['top', 'right', 'bottom', 'left']}
      >
        <TechnicianAuthProvider>
          <LanguageProvider>
            <RootNavigator />
          </LanguageProvider>
        </TechnicianAuthProvider>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

export default App;
