import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { AuthProvider } from '@/auth/AuthContext';
import { OrgSetupProvider } from '@/auth/orgSetup';
import { OrgContextProvider } from '@/context';
import { ThemeProvider, useTheme } from '@/theme/ThemeContext';

function RootNavigator() {
  const { palette, resolvedMode } = useTheme();

  return (
    <>
      <StatusBar style={resolvedMode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.bg },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="org-setup" />
        <Stack.Screen name="context" />
        <Stack.Screen name="no-access" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="reports/[id]" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <OrgSetupProvider>
          <OrgContextProvider>
            <RootNavigator />
          </OrgContextProvider>
        </OrgSetupProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
