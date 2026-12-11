import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Lock,
  LogIn,
  Mail,
  Moon,
  Phone,
  Sun,
  User,
} from 'lucide-react-native';
import { BikeSelector } from '../components/BikeSelector';
import { GoogleSignInButton } from '../components/SocialBrandButtons';
import { useApp } from '../contexts/AppContext';
import { isSupabaseConfigured, signInWithSocialProvider, supabase } from '../services/supabase';

export default function LoginScreen() {
  const { setPresentationMode, colors, theme, toggleTheme } = useApp();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [bikeBrand, setBikeBrand] = useState('');
  const [bikeModel, setBikeModel] = useState('');
  const [bikeCc, setBikeCc] = useState<number | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(22)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        tension: 50,
        friction: 8,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  const showFeedback = (type: 'error' | 'success', text: string) => {
    setFeedback({ type, text });
    if (Platform.OS !== 'web') {
      Alert.alert(type === 'error' ? 'Atenção' : 'Sucesso', text);
    }
  };

  const handleEmailAuth = async () => {
    setFeedback(null);

    if (!isSupabaseConfigured) {
      showFeedback(
        'error',
        'Supabase não configurado no .env. Use o Modo Apresentação para testar.'
      );
      return;
    }

    if (!email.trim() || !password.trim()) {
      showFeedback('error', 'Informe seu e-mail e senha.');
      return;
    }

    if (isSignUp) {
      if (!fullName.trim() || !phone.trim()) {
        showFeedback('error', 'Informe seu nome completo e número de contato/WhatsApp.');
        return;
      }
      if (password.length < 6) {
        showFeedback('error', 'A senha deve ter pelo menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        showFeedback('error', 'As duas senhas não coincidem.');
        return;
      }
      if (!bikeBrand || !bikeModel || !bikeCc) {
        showFeedback('error', 'Selecione a marca, o modelo e a cilindrada da sua moto.');
        return;
      }
    }

    setLoading(true);
    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              phone: phone.trim(),
              bike_brand: bikeBrand,
              bike_model: bikeModel,
              bike_cc: String(bikeCc),
            },
          },
        });
        if (error) throw error;

        if (data.session) {
          showFeedback('success', 'Conta criada e conectada com sucesso!');
        } else {
          showFeedback(
            'success',
            'Cadastro realizado! Verifique seu e-mail para confirmar a conta antes de entrar.'
          );
          setIsSignUp(false);
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          if (error.message.includes('Invalid login credentials')) {
            throw new Error('E-mail ou senha incorretos (ou conta ainda não cadastrada).');
          }
          if (error.message.includes('Email not confirmed')) {
            throw new Error('Confirme seu e-mail antes de fazer login.');
          }
          throw error;
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao autenticar.';
      showFeedback('error', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSocial = async () => {
    setFeedback(null);
    if (!isSupabaseConfigured) {
      showFeedback(
        'error',
        'Configure o Supabase para usar login com Google, ou entre no Modo Apresentação.'
      );
      return;
    }

    try {
      await signInWithSocialProvider('google');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro no login com Google.';
      showFeedback('error', msg);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { backgroundColor: colors.bg }]}
    >
      <Pressable
        style={[
          styles.themeBtn,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
        onPress={toggleTheme}
      >
        {theme === 'dark' ? (
          <Sun size={18} color={colors.accent} />
        ) : (
          <Moon size={18} color={colors.accent} />
        )}
        <Text style={[styles.themeBtnText, { color: colors.text }]}>
          {theme === 'dark' ? 'Modo Claro' : 'Modo Escuro'}
        </Text>
      </Pressable>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              opacity: fadeAnim,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.logoBadgeDark}>
              <Image
                source={require('../../assets/logo-riders-free.png')}
                style={styles.logoImage}
                resizeMode="contain"
              />
            </View>
            <Text style={[styles.title, { color: colors.text }]}>Riders Free</Text>
            <Text style={[styles.subtitle, { color: colors.textSubtle }]}>
              Rotas, quilometragem do grupo e próximos rolês
            </Text>
          </View>

          {feedback && (
            <View
              style={[
                styles.feedbackBox,
                {
                  backgroundColor:
                    feedback.type === 'error'
                      ? 'rgba(220, 38, 38, 0.14)'
                      : colors.accentSoft,
                  borderColor:
                    feedback.type === 'error' ? colors.danger : colors.success,
                },
              ]}
            >
              {feedback.type === 'error' ? (
                <AlertCircle size={18} color={colors.danger} />
              ) : (
                <CheckCircle2 size={18} color={colors.success} />
              )}
              <Text
                style={[
                  styles.feedbackText,
                  {
                    color:
                      feedback.type === 'error' ? colors.danger : colors.success,
                  },
                ]}
              >
                {feedback.text}
              </Text>
            </View>
          )}

          {isSignUp && (
            <>
              <View
                style={[
                  styles.inputGroup,
                  { backgroundColor: colors.inputBg, borderColor: colors.border },
                ]}
              >
                <User size={18} color={colors.textSubtle} />
                <TextInput
                  style={[styles.input, { color: colors.text }]}
                  placeholder="Nome completo"
                  placeholderTextColor={colors.textSubtle}
                  value={fullName}
                  onChangeText={setFullName}
                />
              </View>

              <View
                style={[
                  styles.inputGroup,
                  { backgroundColor: colors.inputBg, borderColor: colors.border },
                ]}
              >
                <Phone size={18} color={colors.textSubtle} />
                <TextInput
                  style={[styles.input, { color: colors.text }]}
                  placeholder="Número de contato / WhatsApp"
                  placeholderTextColor={colors.textSubtle}
                  keyboardType="phone-pad"
                  value={phone}
                  onChangeText={setPhone}
                />
              </View>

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
            </>
          )}

          <View
            style={[
              styles.inputGroup,
              { backgroundColor: colors.inputBg, borderColor: colors.border },
            ]}
          >
            <Mail size={18} color={colors.textSubtle} />
            <TextInput
              style={[styles.input, { color: colors.text }]}
              placeholder="E-mail"
              placeholderTextColor={colors.textSubtle}
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
          </View>

          <View
            style={[
              styles.inputGroup,
              { backgroundColor: colors.inputBg, borderColor: colors.border },
            ]}
          >
            <Lock size={18} color={colors.textSubtle} />
            <TextInput
              style={[styles.input, { color: colors.text }]}
              placeholder="Senha"
              placeholderTextColor={colors.textSubtle}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
          </View>

          {isSignUp && (
            <View
              style={[
                styles.inputGroup,
                { backgroundColor: colors.inputBg, borderColor: colors.border },
              ]}
            >
              <Lock size={18} color={colors.textSubtle} />
              <TextInput
                style={[styles.input, { color: colors.text }]}
                placeholder="Confirmar senha"
                placeholderTextColor={colors.textSubtle}
                secureTextEntry
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />
            </View>
          )}

          <Pressable
            style={[
              styles.primaryBtn,
              { backgroundColor: colors.accent },
              loading && styles.disabledBtn,
            ]}
            onPress={handleEmailAuth}
            disabled={loading}
          >
            <LogIn size={18} color="#fff" />
            <Text style={styles.primaryBtnText}>
              {loading
                ? 'Aguarde...'
                : isSignUp
                ? 'Criar Conta'
                : 'Entrar'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setFeedback(null);
              setIsSignUp((v) => !v);
            }}
            style={styles.switchLink}
          >
            <Text style={[styles.switchLinkText, { color: colors.textMuted }]}>
              {isSignUp ? 'Já tem conta? Fazer login' : 'Não tem conta? Cadastre-se'}
            </Text>
          </Pressable>

          <View style={styles.dividerRow}>
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <Text style={[styles.dividerText, { color: colors.textSubtle }]}>
              ou entre com
            </Text>
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
          </View>

          <View style={styles.socialStack}>
            <GoogleSignInButton onPress={handleSocial} />
          </View>

          <Pressable
            style={[
              styles.demoBtn,
              { borderColor: colors.accent, backgroundColor: colors.accentSoft },
            ]}
            onPress={() => setPresentationMode(true)}
          >
            <Eye size={18} color={colors.accent} />
            <Text style={[styles.demoBtnText, { color: colors.accent }]}>
              Modo Apresentação (Demo)
            </Text>
          </Pressable>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 42,
  },
  themeBtn: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 10,
  },
  themeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingBottom: 28,
  },
  card: {
    borderRadius: 22,
    padding: 24,
    borderWidth: 1,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  logoBadgeDark: {
    width: 112,
    height: 112,
    borderRadius: 28,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    padding: 10,
  },
  logoImage: {
    width: 92,
    height: 92,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
  },
  feedbackBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  inputGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    paddingLeft: 10,
    fontSize: 15,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 4,
  },
  disabledBtn: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
  switchLink: {
    alignItems: 'center',
    marginTop: 12,
  },
  switchLinkText: {
    fontSize: 13,
    fontWeight: '600',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
  },
  divider: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 12,
    marginHorizontal: 10,
  },
  socialStack: {
    gap: 10,
  },
  demoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  demoBtnText: {
    fontWeight: '700',
    fontSize: 13,
  },
});
