import React, { useEffect } from 'react';
import {
  Alert,
  BackHandler,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Download } from 'lucide-react-native';
import { useApp } from '../contexts/AppContext';
import { APP_VERSION } from '../utils/version';

interface ForceUpdateScreenProps {
  latestVersion: string;
  downloadUrl: string;
  message?: string;
}

export function ForceUpdateScreen({
  latestVersion,
  downloadUrl,
  message,
}: ForceUpdateScreenProps) {
  const { colors } = useApp();
  const insets = useSafeAreaInsets();

  // Impede que o botão Voltar do Android feche a tela de atualização obrigatória
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

  const handleDownload = async () => {
    if (!downloadUrl) return;
    try {
      await Linking.openURL(downloadUrl);
    } catch {
      Alert.alert(
        'Abrir Download',
        `Não foi possível abrir o navegador automaticamente. Copie e abra este link:\n\n${downloadUrl}`
      );
    }
  };

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.bg,
          paddingTop: Math.max(24, insets.top + 16),
          paddingBottom: Math.max(24, insets.bottom + 16),
        },
      ]}
    >
      <View
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={styles.logoBadgeDark}>
          <Image
            source={require('../../assets/logo-riders-free.png')}
            style={styles.logo}
            resizeMode="contain"
          />
        </View>

        <Text style={[styles.title, { color: colors.text }]}>
          Atualização Obrigatória
        </Text>

        <Text style={[styles.message, { color: colors.textMuted }]}>
          {message ||
            'Uma nova versão do Riders Free está disponível. Baixe a versão mais atual para continuar utilizando o aplicativo.'}
        </Text>

        <View
          style={[
            styles.versionBox,
            { backgroundColor: colors.inputBg, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.versionText, { color: colors.textSubtle }]}>
            Sua versão:{' '}
            <Text style={{ fontWeight: '800', color: colors.danger }}>
              {APP_VERSION}
            </Text>
          </Text>
          <Text style={[styles.versionText, { color: colors.textSubtle }]}>
            Nova versão:{' '}
            <Text style={{ fontWeight: '800', color: colors.accent }}>
              {latestVersion}
            </Text>
          </Text>
        </View>

        <Pressable
          onPress={handleDownload}
          disabled={!downloadUrl}
          style={({ pressed }) => [
            styles.downloadBtn,
            {
              backgroundColor: colors.accent,
              opacity: !downloadUrl ? 0.6 : pressed ? 0.85 : 1,
            },
          ]}
        >
          <Download size={18} color="#fff" />
          <Text style={styles.downloadBtnText}>Baixar Versão Atual</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 22,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
  },
  logoBadgeDark: {
    width: 96,
    height: 96,
    borderRadius: 24,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    marginBottom: 16,
  },
  logo: { width: 76, height: 76 },
  title: {
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 10,
  },
  message: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  versionBox: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 18,
  },
  versionText: { fontSize: 12 },
  downloadBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    paddingVertical: 14,
  },
  downloadBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
