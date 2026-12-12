import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Clock, Phone, ShieldAlert } from 'lucide-react-native';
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
    isPendingMemberApproval,
    updateContactInfo,
    refreshData,
    signOut,
    colors,
    theme,
  } = useApp();
  const segments = useSegments();
  const router = useRouter();

  const [phoneInput, setPhoneInput] = useState('');
  const [bikeBrand, setBikeBrand] = useState('');
  const [bikeModel, setBikeModel] = useState('');
  const [bikeCc, setBikeCc] = useState<number | null>(null);
  const [savingPhone, setSavingPhone] = useState(false);

  const [forceUpdate, setForceUpdate] = useState<{
    latestVersion: string;
    downloadUrl: string;
    message?: string;
  } | null>(null);

  const checkAppVersion = async () => {
    if (!isSupabaseConfigured) return;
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
        setForceUpdate({
          latestVersion: data.latest_version || data.min_version,
          downloadUrl: data.download_url.trim(),
          message: data.update_message || undefined,
        });
      } else {
        setForceUpdate(null);
      }
    } catch {
      // ignora se a tabela ainda não foi criada no Supabase
    }
  };

  useEffect(() => {
    checkAppVersion();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkAppVersion();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (isLoading) return;
    const inAuthGroup = segments[0] === 'login' || segments[0] === 'auth';

    if (!isAuthenticated && !inAuthGroup) {
      router.replace('/login');
    } else if (isAuthenticated && segments[0] === 'login') {
      router.replace('/(tabs)');
    }
  }, [isAuthenticated, isLoading, segments]);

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
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar contato.';
      Alert.alert('Erro', msg);
    } finally {
      setSavingPhone(false);
    }
  };

  if (isLoading) {
    return (
      <View style={[styles.loader, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (forceUpdate) {
    return (
      <>
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <ForceUpdateScreen
          latestVersion={forceUpdate.latestVersion}
          downloadUrl={forceUpdate.downloadUrl}
          message={forceUpdate.message}
        />
      </>
    );
  }

  if (isAuthenticated && isDeviceBlocked) {
    return (
      <View style={[styles.loader, { backgroundColor: colors.bg, padding: 24 }]}>
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <ShieldAlert size={48} color={colors.danger} />
        <Text style={[styles.modalTitle, { color: colors.text, marginTop: 14, textAlign: 'center' }]}>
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
    );
  }

  if (isAuthenticated && isPendingMemberApproval) {
    return (
      <View style={[styles.loader, { backgroundColor: colors.bg, padding: 24 }]}>
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <Clock size={48} color={colors.accent} />
        <Text style={[styles.modalTitle, { color: colors.text, marginTop: 14, textAlign: 'center' }]}>
          Cadastro em Análise
        </Text>
        <Text style={[styles.modalSub, { color: colors.textMuted }]}>
          Seu cadastro foi enviado para pré-aprovação da liderança do Riders Free. Assim que um líder aprovar, seu acesso será liberado automaticamente.
        </Text>
        <Pressable
          style={[styles.saveBtn, { backgroundColor: colors.accent, maxWidth: 260 }]}
          onPress={refreshData}
        >
          <Text style={styles.saveBtnText}>Verificar Novamente</Text>
        </Pressable>
        <Pressable
          style={[
            styles.saveBtn,
            { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, maxWidth: 260, marginTop: 10 },
          ]}
          onPress={signOut}
        >
          <Text style={[styles.saveBtnText, { color: colors.text }]}>Sair da Conta</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="login" />
        <Stack.Screen name="(tabs)" />
      </Stack>

      {/* Obrigatório após login com Google/Facebook caso ainda não tenha telefone no banco */}
      <Modal
        visible={needsPhoneSetup}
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
              onChange={(next) => {
                setBikeBrand(next.brand);
                setBikeModel(next.model);
                setBikeCc(next.cc);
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
    </>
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
