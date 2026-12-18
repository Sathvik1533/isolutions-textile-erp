import React from 'react';
import { Tabs } from 'expo-router';
import { Bot, FileBarChart2, Home, Menu } from 'lucide-react-native';

import { useTheme } from '@/theme/ThemeContext';

export default function TabsLayout() {
  const { palette, tokens } = useTheme();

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
