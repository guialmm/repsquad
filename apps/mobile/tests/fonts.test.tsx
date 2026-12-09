/**
 * A Inter só é usada depois que carrega. Enquanto carrega, ou se falhar, o app usa a
 * fonte do sistema com o peso original, para nenhum texto pedir uma família que não existe.
 */
import { render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { StyleSheet, Text as NativeText } from "react-native";

import RootLayout from "@/app/_layout";
import { Text } from "@/components/text";
import { FontsReadyContext, useTheme } from "@/theme";

const mockUseFonts = jest.fn<[boolean, Error | null], []>();
jest.mock("expo-font", () => ({ useFonts: () => mockUseFonts() }));
jest.mock("@/monitoring/sentry", () => ({ initSentry: () => undefined }));

// O layout carrega todos os contextos do app; aqui só interessam a fonte e o cabeçalho.
function mockPassThrough({ children }: { children: ReactNode }) {
  return children;
}
jest.mock("@/auth/auth-context", () => ({
  AuthProvider: mockPassThrough,
  useAuth: () => ({ user: null, isLoading: false }),
}));
jest.mock("@/preferences/preferences-context", () => ({ PreferencesProvider: mockPassThrough }));
jest.mock("@/workouts/outbox-context", () => ({ OutboxProvider: mockPassThrough }));
jest.mock("@/api/health-context", () => ({ ApiHealthProvider: mockPassThrough }));
jest.mock("@/exercises/exercises-context", () => ({ ExercisesProvider: mockPassThrough }));

let mockScreenOptions: { headerTitleStyle?: object } = {};
jest.mock("expo-router", () => {
  const { Text: AppText } = jest.requireActual("@/components/text");
  function Stack({ screenOptions }: { screenOptions: { headerTitleStyle?: object } }) {
    mockScreenOptions = screenOptions;
    return <AppText style={{ fontWeight: "700" }}>Tela do app</AppText>;
  }
  Stack.Screen = () => null;
  return { Stack };
});

function styleOf(text: string) {
  return StyleSheet.flatten(screen.getByText(text).props.style);
}

function Heading() {
  const { headingStyle } = useTheme();
  return <NativeText style={headingStyle}>Título</NativeText>;
}

describe("Text", () => {
  test("fica na fonte do sistema com o peso pedido enquanto a Inter não está pronta", async () => {
    await render(<Text style={{ fontWeight: "600" }}>Olá</Text>);

    expect(styleOf("Olá").fontFamily).toBeUndefined();
    expect(styleOf("Olá").fontWeight).toBe("600");
  });

  test("troca o peso pelo arquivo da Inter quando ela está pronta", async () => {
    await render(
      <FontsReadyContext.Provider value>
        <Text style={{ fontWeight: "600" }}>Olá</Text>
      </FontsReadyContext.Provider>,
    );

    expect(styleOf("Olá").fontFamily).toBe("Inter_600SemiBold");
    expect(styleOf("Olá").fontWeight).toBeUndefined();
  });

  test("os títulos usam negrito do sistema sem a Inter e a Inter Bold com ela", async () => {
    const { rerender } = await render(<Heading />);
    expect(styleOf("Título")).toMatchObject({ fontWeight: "700" });
    expect(styleOf("Título").fontFamily).toBeUndefined();

    await rerender(
      <FontsReadyContext.Provider value>
        <Heading />
      </FontsReadyContext.Provider>,
    );
    expect(styleOf("Título").fontFamily).toBe("Inter_700Bold");
  });
});

describe("RootLayout", () => {
  test("enquanto a Inter carrega, mostra a abertura na fonte do sistema", async () => {
    mockUseFonts.mockReturnValue([false, null]);
    await render(<RootLayout />);

    expect(screen.getByLabelText("Carregando o RepSquad")).toBeOnTheScreen();
    expect(styleOf("RepSquad").fontFamily).toBeUndefined();
    expect(styleOf("RepSquad").fontWeight).toBe("700");
  });

  test("se a Inter falhar, abre o app na fonte do sistema", async () => {
    mockUseFonts.mockReturnValue([false, new Error("sem rede")]);
    await render(<RootLayout />);

    expect(styleOf("Tela do app").fontFamily).toBeUndefined();
    expect(styleOf("Tela do app").fontWeight).toBe("700");
    expect(mockScreenOptions.headerTitleStyle).toEqual({ fontSize: 16, fontWeight: "700" });
  });

  test("com a Inter carregada, o app e o cabeçalho usam a Inter", async () => {
    mockUseFonts.mockReturnValue([true, null]);
    await render(<RootLayout />);

    expect(styleOf("Tela do app").fontFamily).toBe("Inter_700Bold");
    expect(mockScreenOptions.headerTitleStyle).toMatchObject({ fontSize: 16, fontFamily: "Inter_700Bold" });
  });
});
