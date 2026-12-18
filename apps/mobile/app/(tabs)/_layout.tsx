import React from 'react';
import { Redirect, Tabs } from 'expo-router';
import { Bot, FileBarChart2, Home, Menu } from 'lucide-react-native';

import { isPreviewBuild } from '@/auth/previewMode';
import { useTheme } from '@/theme/ThemeContext';

export default function TabsLayout() {
  const { palette, tokens } = useTheme();

  // No real session exists until T04, so a release build must never show these screens (they hold sample figures),
  // not even through a deep link. T04 replaces this with a real session guard.
  if (!isPreviewBuild()) {
    return <Redirect href="/" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerStyle: {
          backgroundColor: palette.bg,
        },
        headerTintColor: palette.text,
        headerTitleStyle: {
          fontSize: tokens.typography.heading.fontSize,
          fontWeight: tokens.typography.heading.fontWeight,
        },
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
          borderTopWidth: tokens.layout.borderWidth,
        },
        tabBarLabelStyle: {
          fontSize: tokens.typography.caption.fontSize,
          fontWeight: tokens.typography.bodyStrong.fontWeight,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarAccessibilityLabel: 'Home tab',
          tabBarIcon: ({ color }) => <Home size={tokens.layout.iconSizeMd} color={color} />,
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          title: 'Reports',
          tabBarAccessibilityLabel: 'Reports tab',
          tabBarIcon: ({ color }) => (
            <FileBarChart2 size={tokens.layout.iconSizeMd} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="ai"
        options={{
          title: 'AI Studio',
          tabBarAccessibilityLabel: 'AI Studio tab',
          tabBarIcon: ({ color }) => <Bot size={tokens.layout.iconSizeMd} color={color} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarAccessibilityLabel: 'More tab',
          tabBarIcon: ({ color }) => <Menu size={tokens.layout.iconSizeMd} color={color} />,
        }}
      />
    </Tabs>
  );
}
