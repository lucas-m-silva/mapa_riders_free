import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Phone } from 'lucide-react-native';
import { BikeSelector } from '../components/BikeSelector';
import { AppProvider, useApp } from '../contexts/AppContext';

function RootNavigator() {
  const { isAuthenticated, isLoading, needsPhoneSetup, updateContactInfo, colors, theme } =
    useApp();
  const segments = useSegments();
  const router = useRouter();

  const [phoneInput, setPhoneInput] = useState('');
  const [bikeBrand, setBikeBrand] = useState('');
  const [bikeModel, setBikeModel] = useState('');
  const [bikeCc, setBikeCc] = useState<number | null>(null);
  const [savingPhone, setSavingPhone] = useState(false);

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

  return (
    <>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="login" />
        <Stack.Screen name="auth/callback" />
        <Stack.Screen name="(tabs)" />
      </Stack>

      {/* Obrigatório após login com Google/Facebook caso ainda não tenha telefone no banco */}
      <Modal visible={needsPhoneSetup} transparent animationType="fade">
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
    <AppProvider>
      <RootNavigator />
    </AppProvider>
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
