import React from 'react';
import { LiquidAuthScreen } from './LiquidAuthScreen';

export function LoginScreen(_props: { navigation?: any }) {
  return <LiquidAuthScreen initialMode="login" />;
}
