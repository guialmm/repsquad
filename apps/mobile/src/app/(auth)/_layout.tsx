import { Redirect, Stack } from "expo-router";

import { useAuth } from "@/auth/auth-context";
import { BrandLoading } from "@/components/brand-loading";

export default function AuthLayout() {
  const { token, isLoading } = useAuth();

  if (isLoading) return <BrandLoading />;
  if (token) return <Redirect href="/" />;

  return <Stack screenOptions={{ headerShown: false }} />;
}
