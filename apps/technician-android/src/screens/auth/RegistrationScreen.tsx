import React from 'react';
import { LiquidAuthScreen } from './LiquidAuthScreen';

export function RegistrationScreen(_props: { navigation?: any }) {
  return <LiquidAuthScreen initialMode="register" />;
}
