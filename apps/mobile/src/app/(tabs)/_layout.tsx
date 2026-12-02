import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, Tabs } from "expo-router";
import type { ComponentProps } from "react";
import type { ColorValue } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { BrandLoading } from "@/components/brand-loading";
import { useTheme } from "@/theme";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

function tabIcon(focusedName: IoniconName, unfocusedName: IoniconName) {
  return function TabBarIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return (
      <Ionicons
        name={focused ? focusedName : unfocusedName}
        size={22}
        color={typeof color === "string" ? color : undefined}
      />
    );
  };
}

export default function TabsLayout() {
  const { token, isLoading } = useAuth();
  const { colors, fontSize, headingStyle } = useTheme();

  if (isLoading) return <BrandLoading />;

  if (!token) {
    return <Redirect href="/login" />;
  }

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.accentText,
        tabBarActiveBackgroundColor: colors.accent,
        tabBarInactiveTintColor: "#F3F1EB",
        tabBarStyle: {
          backgroundColor: "#171717",
          borderTopColor: colors.accent,
          borderTopWidth: 2,
        },
        tabBarLabelStyle: {
          fontSize: fontSize.xs,
          ...headingStyle,
        },
        headerStyle: {
          backgroundColor: "#171717",
        },
        headerTintColor: "#FBF8F1",
        headerTitle: "RepSquad",
        headerTitleAlign: "left",
        headerTitleStyle: { ...headingStyle, fontSize: 23 },
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Treino",
          tabBarIcon: tabIcon("barbell", "barbell-outline"),
        }}
      />
      <Tabs.Screen
        name="routines"
        options={{
          title: "Fichas",
          tabBarIcon: tabIcon("folder", "folder-outline"),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "Histórico",
          tabBarIcon: tabIcon("time", "time-outline"),
        }}
      />
      <Tabs.Screen
        name="exercises"
        options={{
          title: "Exercícios",
          tabBarIcon: tabIcon("list", "list-outline"),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Perfil",
          tabBarIcon: tabIcon("person", "person-outline"),
        }}
      />
    </Tabs>
  );
}
