import { setAuthToken } from "@/api/client";

import { takeUnmatchedRequests } from "./helpers/mock-api";

// O Jest não tem o runtime nativo do Reanimated disponível.
jest.mock("react-native-reanimated", () => {
  const { createElement } = jest.requireActual<typeof import("react")>("react");
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    __esModule: true,
    default: {
      View: ({ entering, ...props }: import("react-native").ViewProps & { entering?: unknown }) => {
        void entering;
        return createElement(View, props);
      },
    },
    FadeIn: { duration: jest.fn() },
    FadeInDown: { duration: jest.fn() },
    useReducedMotion: jest.fn(() => false),
    useSharedValue: (initial: number) => ({ get: () => initial, set: jest.fn() }),
    useAnimatedStyle: (style: () => unknown) => style(),
    withSequence: jest.fn(() => 1),
    withTiming: (value: number) => value,
  };
});

/**
 * Roda antes de cada arquivo de teste (configurado em "setupFilesAfterEnv" no package.json).
 *
 * O expo-secure-store guarda o login no cofre do celular, que não existe no teste.
 * Aqui ele vira um cofre em memória, zerado a cada teste: o código de login de verdade
 * (src/auth/storage.ts) roda inteiro, sem mock nenhum nele.
 */
// O nome começa com "mock" porque o jest.mock só aceita variáveis assim.
const mockSecureStore = new Map<string, string>();

jest.mock("expo-secure-store", () => ({
  setItemAsync: async (key: string, value: string) => void mockSecureStore.set(key, value),
  getItemAsync: async (key: string) => mockSecureStore.get(key) ?? null,
  deleteItemAsync: async (key: string) => void mockSecureStore.delete(key),
}));

beforeEach(() => {
  mockSecureStore.clear();
  setAuthToken(null);
});

// Chamada à API que o teste não combinou no mockApi reprova o teste, mesmo que a tela
// tenha tratado o erro (ex.: mostrado "sem conexão").
afterEach(() => {
  const unmatched = takeUnmatchedRequests();
  if (unmatched.length > 0) {
    throw new Error(
      `A tela chamou rotas que o teste não combinou no mockApi: ${unmatched.join(", ")}`,
    );
  }
});
