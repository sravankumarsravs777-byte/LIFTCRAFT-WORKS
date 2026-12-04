import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootNavigator } from './src/navigation/RootNavigator';
import { TechnicianAuthProvider } from './src/services/auth-context';

function App(): React.JSX.Element {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <TechnicianAuthProvider>
        <RootNavigator />
      </TechnicianAuthProvider>
    </SafeAreaProvider>
  );
}

export default App;
