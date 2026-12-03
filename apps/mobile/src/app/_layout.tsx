import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { ApiHealthProvider } from "@/api/health-context";
import { AuthProvider } from "@/auth/auth-context";
import { BrandLoading } from "@/components/brand-loading";
import { ExercisesProvider } from "@/exercises/exercises-context";
import { initSentry } from "@/monitoring/sentry";
import { PreferencesProvider } from "@/preferences/preferences-context";
import { BrandFontContext, headingFontFamily, useTheme } from "@/theme";
import { OutboxProvider } from "@/workouts/outbox-context";

// Antes de tudo, para pegar também os erros da abertura. Sem EXPO_PUBLIC_SENTRY_DSN, não faz nada.
initSentry();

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
  const { headingStyle } = useTheme();

  return (
    <AuthProvider>
      <PreferencesProvider>
        <OutboxProvider>
          <ApiHealthProvider>
            <ExercisesProvider>
              <StatusBar style="light" />
              <Stack
                screenOptions={{
                  headerShown: false,
                  headerStyle: { backgroundColor: "#171717" },
                  headerTintColor: "#FBF8F1",
                  headerTitleStyle: { ...headingStyle, fontSize: 20 },
                  headerShadowVisible: false,
                }}
              >
                <Stack.Screen name="exercises/[id]" options={{ headerShown: true }} />
                <Stack.Screen name="exercises/new" options={{ headerShown: true }} />
                <Stack.Screen name="history/[id]" options={{ headerShown: true }} />
                <Stack.Screen name="history/exercise/[id]" options={{ headerShown: true }} />
                <Stack.Screen name="groups/index" options={{ headerShown: true }} />
                <Stack.Screen name="groups/[id]" options={{ headerShown: true }} />
                <Stack.Screen name="stats" options={{ headerShown: true }} />
              </Stack>
            </ExercisesProvider>
          </ApiHealthProvider>
        </OutboxProvider>
      </PreferencesProvider>
    </AuthProvider>
  );
}
