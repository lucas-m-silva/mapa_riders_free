import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Menu, Moon, Phone, ShieldAlert, Sun } from 'lucide-react-native';
import { BikeSelector } from '../components/BikeSelector';
import { ForceUpdateScreen } from '../components/ForceUpdateScreen';
import { AppProvider, useApp } from '../contexts/AppContext';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import { APP_VERSION, isVersionOutdated } from '../utils/version';

function RootNavigator() {
  const {
    isAuthenticated,
    isLoading,
    needsPhoneSetup,
    isDeviceBlocked,
    updateContactInfo,
    signOut,
    colors,
    theme,
    toggleTheme,
  } = useApp();
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const router = useRouter();

  const [phoneInput, setPhoneInput] = useState('');
  const [bikeBrand, setBikeBrand] = useState('');
  const [bikeModel, setBikeModel] = useState('');
  const [bikeCc, setBikeCc] = useState<number | null>(null);
  const [bikeYear, setBikeYear] = useState<number | null>(null);
  const [savingPhone, setSavingPhone] = useState(false);

  const [forceUpdate, setForceUpdate] = useState<{
    latestVersion: string;
    downloadUrl: string;
    message?: string;
  } | null>(null);
  const lastVersionCheckRef = useRef<number>(0);

  const checkAppVersion = async (forceCheck = false) => {
    if (Platform.OS === 'web' || !isSupabaseConfigured) return;
    const now = Date.now();
    if (!forceCheck && now - lastVersionCheckRef.current < 5000) return;
    lastVersionCheckRef.current = now;
    try {
      const { data } = await supabase
        .from('app_config')
        .select('min_version, latest_version, download_url, update_message')
        .eq('id', 1)
        .single();

      if (
        data?.min_version &&
        Boolean(data?.download_url?.trim()) &&
        isVersionOutdated(APP_VERSION, data.min_version)
      ) {
        const nextUpdate = {
          latestVersion: data.latest_version || data.min_version,
          downloadUrl: data.download_url.trim(),
          message: data.update_message || undefined,
        };
        setForceUpdate((prev) =>
          prev &&
          prev.latestVersion === nextUpdate.latestVersion &&
          prev.downloadUrl === nextUpdate.downloadUrl &&
          prev.message === nextUpdate.message
            ? prev
            : nextUpdate
        );
      } else {
        setForceUpdate((prev) => (prev === null ? prev : null));
      }
    } catch {
      // ignora se a tabela ainda não foi criada no Supabase
    }
  };

  useEffect(() => {
    checkAppVersion(true);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkAppVersion(false);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (isLoading || forceUpdate || isDeviceBlocked) return;
    const inAuthGroup = segments[0] === 'login' || segments[0] === 'auth';

    if (!isAuthenticated && !inAuthGroup) {
      router.replace('/login');
    } else if (isAuthenticated && segments[0] === 'login') {
      router.replace('/(tabs)');
    }
  }, [isAuthenticated, isLoading, forceUpdate, isDeviceBlocked, segments]);

  const handleSavePhone = async () => {
    if (!phoneInput.trim() || phoneInput.trim().length < 8) {
      Alert.alert('Número obrigatório', 'Informe um número de contato/WhatsApp válido.');
      return;
    }
    setSavingPhone(true);
    try {
      await updateContactInfo(phoneInput.trim(), {
        brand: bikeBrand || undefined,
        model: bikeModel || undefined,
        cc: bikeCc,
        year: bikeYear,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar contato.';
      Alert.alert('Erro', msg);
    } finally {
      setSavingPhone(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      {/* Mantém o Stack sempre montado para evitar loops de redirecionamento e piscadas no Android 12/MIUI */}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="login" />
        <Stack.Screen name="(tabs)" />
      </Stack>

      {/* Overlay estável de carregamento inicial (sem desmontar o navegador) */}
      {isLoading && !forceUpdate && (
        <View style={[styles.fullOverlay, { backgroundColor: colors.bg }]}>
          <View
            style={{
              paddingHorizontal: 14,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              backgroundColor: colors.tabBar,
              paddingTop: insets.top,
              height: 58 + insets.top,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View
                style={{
                  padding: 8,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                }}
              >
                <Menu size={20} color={colors.text} />
              </View>
              <Text style={{ fontSize: 19, fontWeight: '900', color: colors.text }}>
                Riders Free
              </Text>
            </View>
            <Pressable
              onPress={toggleTheme}
              style={{
                padding: 8,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.card,
              }}
            >
              {theme === 'dark' ? (
                <Sun size={18} color={colors.accent} />
              ) : (
                <Moon size={18} color={colors.accent} />
              )}
            </Pressable>
          </View>
          <View style={[styles.loader, { backgroundColor: colors.bg }]}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        </View>
      )}

      {/* Overlay absoluto fixo para Atualização Obrigatória (sem desmontar o Stack nem piscar com Login) */}
      {forceUpdate && (
        <View style={styles.fullOverlay}>
          <ForceUpdateScreen
            latestVersion={forceUpdate.latestVersion}
            downloadUrl={forceUpdate.downloadUrl}
            message={forceUpdate.message}
          />
        </View>
      )}

      {/* Overlay absoluto fixo para Dispositivo Bloqueado */}
      {!forceUpdate && isAuthenticated && isDeviceBlocked && (
        <View
          style={[
            styles.fullOverlay,
            styles.loader,
            { backgroundColor: colors.bg, padding: 24 },
          ]}
        >
          <ShieldAlert size={48} color={colors.danger} />
          <Text
            style={[
              styles.modalTitle,
              { color: colors.text, marginTop: 14, textAlign: 'center' },
            ]}
          >
            Acesso Bloqueado
          </Text>
          <Text style={[styles.modalSub, { color: colors.textMuted }]}>
            Este dispositivo foi bloqueado pela liderança do Riders Free. Caso acredite que seja um engano, entre em contato com um líder do grupo.
          </Text>
          <Pressable
            style={[styles.saveBtn, { backgroundColor: colors.danger, maxWidth: 260 }]}
            onPress={signOut}
          >
            <Text style={styles.saveBtnText}>Sair</Text>
          </Pressable>
        </View>
      )}

      {/* Obrigatório após login caso ainda não tenha telefone no banco */}
      <Modal
        visible={needsPhoneSetup && !forceUpdate && !isLoading}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={[styles.iconBadge, { backgroundColor: colors.accentSoft }]}>
              <Phone size={24} color={colors.accent} />
            </View>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Complete seu contato
            </Text>
            <Text style={[styles.modalSub, { color: colors.textSubtle }]}>
              Para segurança do grupo nos rolês, informe seu número de WhatsApp/contato.
            </Text>

            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              placeholder="WhatsApp / Telefone (ex: (86) 99999-9999)"
              placeholderTextColor={colors.textSubtle}
              keyboardType="phone-pad"
              value={phoneInput}
              onChangeText={setPhoneInput}
            />

            <BikeSelector
              brand={bikeBrand}
              model={bikeModel}
              cc={bikeCc}
              year={bikeYear}
              onChange={(next) => {
                setBikeBrand(next.brand);
                setBikeModel(next.model);
                setBikeCc(next.cc);
                if (next.year !== undefined) setBikeYear(next.year);
              }}
            />

            <Pressable
              style={[styles.saveBtn, { backgroundColor: colors.accent }]}
              onPress={handleSavePhone}
              disabled={savingPhone}
            >
              <Text style={styles.saveBtnText}>
                {savingPhone ? 'Salvando...' : 'Salvar e Continuar'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  fullOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
  },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    alignItems: 'center',
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 6,
  },
  modalSub: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
  },
  input: {
    width: '100%',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
    borderWidth: 1,
    fontSize: 14,
  },
  saveBtn: {
    width: '100%',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  saveBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
});
