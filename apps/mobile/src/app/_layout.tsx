import {
  Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold,
} from "@expo-google-fonts/inter";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { ApiHealthProvider } from "@/api/health-context";
import { AuthProvider } from "@/auth/auth-context";
import { BrandLoading } from "@/components/brand-loading";
import { ExercisesProvider } from "@/exercises/exercises-context";
import { initSentry } from "@/monitoring/sentry";
import { PreferencesProvider } from "@/preferences/preferences-context";
import { fonts, useTheme } from "@/theme";
import { OutboxProvider } from "@/workouts/outbox-context";

// Antes de tudo, para pegar também os erros da abertura. Sem EXPO_PUBLIC_SENTRY_DSN, não faz nada.
initSentry();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold,
  });
  // Sem as fontes, o Android avisa a cada texto. Se falharem, seguimos com a do sistema.
  if (!fontsLoaded && !fontError) return <BrandLoading />;
  return <AppNavigator />;
}

function AppNavigator() {
  const { colors, isDark } = useTheme();

  return (
    <AuthProvider>
      <PreferencesProvider>
        <OutboxProvider>
          <ApiHealthProvider>
            <ExercisesProvider>
              <StatusBar style={isDark ? "light" : "dark"} />
              <Stack
                screenOptions={{
                  headerShown: false,
                  headerStyle: { backgroundColor: colors.background },
                  headerTintColor: colors.text,
                  headerTitleStyle: { fontSize: 16, fontFamily: fonts.bold },
                  headerShadowVisible: false,
                  headerBackButtonDisplayMode: "minimal",
                  contentStyle: { backgroundColor: colors.background },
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
