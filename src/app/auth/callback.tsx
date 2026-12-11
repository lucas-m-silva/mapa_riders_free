import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../../contexts/AppContext';
import { supabase } from '../../services/supabase';

export default function AuthCallbackScreen() {
  const router = useRouter();
  const { colors, setPresentationMode } = useApp();

  useEffect(() => {
    (async () => {
      try {
        await setPresentationMode(false);

        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          const url = window.location.href;
          const hashPart = url.split('#')[1];
          const queryPart = url.split('?')[1]?.split('#')[0];

          const params: Record<string, string> = {};
          for (const part of [queryPart, hashPart]) {
            if (!part) continue;
            part.split('&').forEach((pair) => {
              const [k, v] = pair.split('=');
              if (k && v) params[decodeURIComponent(k)] = decodeURIComponent(v);
            });
          }

          if (params.access_token && params.refresh_token) {
            await supabase.auth.setSession({
              access_token: params.access_token,
              refresh_token: params.refresh_token,
            });
          } else if (params.code) {
            await supabase.auth.exchangeCodeForSession(params.code);
          }
        }

        const { data } = await supabase.auth.getSession();
        if (data.session) {
          router.replace('/(tabs)');
        } else {
          router.replace('/login');
        }
      } catch {
        router.replace('/login');
      }
    })();
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ActivityIndicator size="large" color={colors.accent} />
      <Text style={[styles.text, { color: colors.textMuted }]}>
        Conectando sua conta Google...
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  text: {
    fontSize: 14,
    fontWeight: '600',
  },
});
