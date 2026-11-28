import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { ApiHealthProvider } from "@/api/health-context";
import { AuthProvider } from "@/auth/auth-context";
import { BrandLoading } from "@/components/brand-loading";
import { ExercisesProvider } from "@/exercises/exercises-context";
import { BrandFontContext, headingFontFamily, useTheme } from "@/theme";

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    [headingFontFamily]: require("../../assets/fonts/BarlowSemiCondensed-Bold.ttf"),
  });
  if (!fontsLoaded && !fontError) return <BrandLoading />;

  return (
    <BrandFontContext value={fontsLoaded}>
      <AppNavigator />
    </BrandFontContext>
  );
}

function AppNavigator() {
  const { colors, headingStyle } = useTheme();

  return (
    <AuthProvider>
      <ApiHealthProvider>
        <ExercisesProvider>
          <StatusBar style="auto" />
          <Stack
            screenOptions={{
              headerShown: false,
              headerStyle: { backgroundColor: colors.surface },
              headerTintColor: colors.text,
              headerTitleStyle: headingStyle,
              headerShadowVisible: false,
            }}
          >
            <Stack.Screen name="exercises/[id]" options={{ headerShown: true }} />
            <Stack.Screen name="exercises/new" options={{ headerShown: true }} />
            <Stack.Screen name="history/[id]" options={{ headerShown: true }} />
            <Stack.Screen name="history/exercise/[id]" options={{ headerShown: true }} />
          </Stack>
        </ExercisesProvider>
      </ApiHealthProvider>
    </AuthProvider>
  );
}
