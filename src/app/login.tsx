import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Image,
  KeyboardAvoidingView,
  Modal,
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
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  Moon,
  Phone,
  Sun,
  User,
  X,
} from 'lucide-react-native';
import { BikeSelector } from '../components/BikeSelector';
import { useApp } from '../contexts/AppContext';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import { RiderType } from '../types/models';
import { getDeviceId } from '../utils/deviceId';

export default function LoginScreen() {
  const { isDeviceBlocked, colors, theme, toggleTheme } = useApp();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [riderType, setRiderType] = useState<RiderType | ''>('');
  const [bikeBrand, setBikeBrand] = useState('');
  const [bikeModel, setBikeModel] = useState('');
  const [bikeCc, setBikeCc] = useState<number | null>(null);
  const [bikeYear, setBikeYear] = useState<number | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetStep, setResetStep] = useState<'email' | 'code'>('email');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetNewPassword, setShowResetNewPassword] = useState(false);
  const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);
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
      if (isDeviceBlocked) {
        showFeedback(
          'error',
          'Este dispositivo está bloqueado pela liderança. Não é possível criar novo cadastro.'
        );
        return;
      }
      if (!fullName.trim() || !phone.trim()) {
        showFeedback('error', 'Informe seu nome completo e número de contato/WhatsApp.');
        return;
      }
      if (!riderType) {
        showFeedback('error', 'Selecione se você é Piloto ou Mochilinha (garupa).');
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
      if (riderType === 'piloto' && (!bikeBrand || !bikeModel || !bikeCc)) {
        showFeedback('error', 'Selecione a marca, o modelo e o ano da sua moto.');
        return;
      }
    }

    setLoading(true);
    try {
      if (isSignUp) {
        const deviceId = await getDeviceId();
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              phone: phone.trim(),
              bike_brand: bikeBrand || null,
              bike_model: bikeModel || null,
              bike_cc: bikeCc ? String(bikeCc) : '',
              bike_year: bikeYear ? String(bikeYear) : '',
              rider_type: riderType || 'piloto',
              device_id: deviceId,
            },
          },
        });
        if (error) throw error;

        if (data.session) {
          showFeedback(
            'success',
            'Conta criada! Seu cadastro está aguardando aprovação de um líder do grupo.'
          );
        } else {
          showFeedback(
            'success',
            'Cadastro realizado! Confirme seu e-mail (verifique também a caixa de spam) para fazer login. Após entrar, seu acesso ficará aguardando aprovação de um líder.'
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
            throw new Error(
              'E-mail ou senha incorretos. Se esqueceu, toque em "Esqueci minha senha" abaixo.'
            );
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

  const handleForgotPassword = () => {
    setFeedback(null);
    setResetFeedback(null);
    setResetEmail(email.trim());
    setResetCode('');
    setResetNewPassword('');
    setResetConfirmPassword('');
    setResetStep('email');
    setResetModalOpen(true);
  };

  const handleSendResetCode = async () => {
    setResetFeedback(null);
    if (!isSupabaseConfigured) {
      setResetFeedback({
        type: 'error',
        text: 'Supabase não configurado no .env.',
      });
      return;
    }
    const targetEmail = resetEmail.trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      setResetFeedback({
        type: 'error',
        text: 'Informe um e-mail válido.',
      });
      return;
    }

    setResetBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(targetEmail);
      if (error) throw error;
      setResetStep('code');
      setResetFeedback({
        type: 'success',
        text: 'Código enviado! Confira seu e-mail (e a caixa de spam) e digite o código de 6 dígitos abaixo.',
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar o código agora.';
      setResetFeedback({ type: 'error', text: msg });
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmResetPassword = async () => {
    setResetFeedback(null);
    const cleanCode = resetCode.trim().replace(/\D/g, '');
    if (cleanCode.length < 6) {
      setResetFeedback({
        type: 'error',
        text: 'Digite o código numérico de 6 dígitos enviado para seu e-mail.',
      });
      return;
    }
    if (resetNewPassword.length < 6) {
      setResetFeedback({
        type: 'error',
        text: 'A nova senha deve ter pelo menos 6 caracteres.',
      });
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setResetFeedback({
        type: 'error',
        text: 'As duas novas senhas não coincidem.',
      });
      return;
    }

    setResetBusy(true);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: resetEmail.trim(),
        token: cleanCode,
        type: 'recovery',
      });
      if (verifyError) {
        throw new Error('Código inválido ou expirado. Solicite um novo código.');
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: resetNewPassword,
      });
      if (updateError) throw updateError;

      setResetModalOpen(false);
      setEmail(resetEmail.trim());
      setPassword('');
      showFeedback('success', 'Senha redefinida com sucesso! Você já pode entrar no aplicativo.');
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível redefinir a senha agora.';
      setResetFeedback({ type: 'error', text: msg });
    } finally {
      setResetBusy(false);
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

              <View style={styles.riderTypeWrap}>
                <Text style={[styles.riderTypeLabel, { color: colors.textMuted }]}>
                  Você participa como: *
                </Text>
                <View style={styles.riderTypeRow}>
                  {(
                    [
                      { key: 'piloto', label: 'Piloto' },
                      { key: 'mochilinha', label: 'Mochilinha (Garupa)' },
                    ] as { key: RiderType; label: string }[]
                  ).map((opt) => {
                    const active = riderType === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => setRiderType(opt.key)}
                        style={[
                          styles.riderTypeBtn,
                          {
                            backgroundColor: active ? colors.accent : colors.inputBg,
                            borderColor: active ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.riderTypeBtnText,
                            { color: active ? '#FFFFFF' : colors.text },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {riderType !== 'mochilinha' && (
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
              )}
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
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={setPassword}
            />
            <Pressable
              onPress={() => setShowPassword((v) => !v)}
              hitSlop={8}
              style={styles.eyeBtn}
              accessibilityLabel={showPassword ? 'Ocultar senha' : 'Ver senha'}
            >
              {showPassword ? (
                <EyeOff size={18} color={colors.textSubtle} />
              ) : (
                <Eye size={18} color={colors.textSubtle} />
              )}
            </Pressable>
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
                secureTextEntry={!showConfirmPassword}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />
              <Pressable
                onPress={() => setShowConfirmPassword((v) => !v)}
                hitSlop={8}
                style={styles.eyeBtn}
                accessibilityLabel={
                  showConfirmPassword
                    ? 'Ocultar confirmação de senha'
                    : 'Ver confirmação de senha'
                }
              >
                {showConfirmPassword ? (
                  <EyeOff size={18} color={colors.textSubtle} />
                ) : (
                  <Eye size={18} color={colors.textSubtle} />
                )}
              </Pressable>
            </View>
          )}

          {!isSignUp && (
            <Pressable
              onPress={handleForgotPassword}
              disabled={loading}
              style={styles.forgotBtn}
            >
              <Text style={[styles.forgotText, { color: colors.accent }]}>
                Esqueci minha senha
              </Text>
            </Pressable>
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

        </Animated.View>
      </ScrollView>

      <Modal
        visible={resetModalOpen}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
        onRequestClose={() => setResetModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Recuperar Senha
              </Text>
              <Pressable onPress={() => setResetModalOpen(false)} hitSlop={8}>
                <X size={22} color={colors.textSubtle} />
              </Pressable>
            </View>

            <Text style={[styles.modalSub, { color: colors.textSubtle }]}>
              {resetStep === 'email'
                ? 'Enviaremos um código de 6 dígitos para o seu e-mail redefinir a senha aqui dentro do app.'
                : 'Digite o código de 6 dígitos recebido no e-mail e escolha sua nova senha.'}
            </Text>

            {resetFeedback && (
              <View
                style={[
                  styles.feedbackBox,
                  {
                    backgroundColor:
                      resetFeedback.type === 'error'
                        ? 'rgba(220, 38, 38, 0.14)'
                        : colors.accentSoft,
                    borderColor:
                      resetFeedback.type === 'error'
                        ? colors.danger
                        : colors.success,
                  },
                ]}
              >
                {resetFeedback.type === 'error' ? (
                  <AlertCircle size={18} color={colors.danger} />
                ) : (
                  <CheckCircle2 size={18} color={colors.success} />
                )}
                <Text
                  style={[
                    styles.feedbackText,
                    {
                      color:
                        resetFeedback.type === 'error'
                          ? colors.danger
                          : colors.success,
                    },
                  ]}
                >
                  {resetFeedback.text}
                </Text>
              </View>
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
                placeholder="Seu e-mail cadastrado"
                placeholderTextColor={colors.textSubtle}
                autoCapitalize="none"
                keyboardType="email-address"
                value={resetEmail}
                onChangeText={setResetEmail}
                editable={!resetBusy}
              />
            </View>

            {resetStep === 'code' && (
              <>
                <View
                  style={[
                    styles.inputGroup,
                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                  ]}
                >
                  <KeyRound size={18} color={colors.textSubtle} />
                  <TextInput
                    style={[styles.input, { color: colors.text }]}
                    placeholder="Código de 6 dígitos"
                    placeholderTextColor={colors.textSubtle}
                    keyboardType="number-pad"
                    maxLength={8}
                    value={resetCode}
                    onChangeText={setResetCode}
                    editable={!resetBusy}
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
                    placeholder="Nova senha"
                    placeholderTextColor={colors.textSubtle}
                    secureTextEntry={!showResetNewPassword}
                    value={resetNewPassword}
                    onChangeText={setResetNewPassword}
                    editable={!resetBusy}
                  />
                  <Pressable
                    onPress={() => setShowResetNewPassword((v) => !v)}
                    hitSlop={8}
                    style={styles.eyeBtn}
                  >
                    {showResetNewPassword ? (
                      <EyeOff size={18} color={colors.textSubtle} />
                    ) : (
                      <Eye size={18} color={colors.textSubtle} />
                    )}
                  </Pressable>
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
                    placeholder="Confirmar nova senha"
                    placeholderTextColor={colors.textSubtle}
                    secureTextEntry={!showResetConfirmPassword}
                    value={resetConfirmPassword}
                    onChangeText={setResetConfirmPassword}
                    editable={!resetBusy}
                  />
                  <Pressable
                    onPress={() => setShowResetConfirmPassword((v) => !v)}
                    hitSlop={8}
                    style={styles.eyeBtn}
                  >
                    {showResetConfirmPassword ? (
                      <EyeOff size={18} color={colors.textSubtle} />
                    ) : (
                      <Eye size={18} color={colors.textSubtle} />
                    )}
                  </Pressable>
                </View>
              </>
            )}

            <Pressable
              style={[
                styles.primaryBtn,
                { backgroundColor: colors.accent },
                resetBusy && styles.disabledBtn,
              ]}
              onPress={
                resetStep === 'email'
                  ? handleSendResetCode
                  : handleConfirmResetPassword
              }
              disabled={resetBusy}
            >
              <Text style={styles.primaryBtnText}>
                {resetBusy
                  ? 'Aguarde...'
                  : resetStep === 'email'
                  ? 'Enviar código'
                  : 'Redefinir senha'}
              </Text>
            </Pressable>

            {resetStep === 'code' && (
              <Pressable
                onPress={handleSendResetCode}
                disabled={resetBusy}
                style={styles.switchLink}
              >
                <Text style={[styles.switchLinkText, { color: colors.accent }]}>
                  Reenviar código
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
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
  eyeBtn: {
    padding: 6,
    marginLeft: 4,
  },
  forgotBtn: {
    alignSelf: 'flex-end',
    marginTop: -4,
    marginBottom: 12,
    paddingVertical: 2,
  },
  forgotText: {
    fontSize: 13,
    fontWeight: '700',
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
  modalSub: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  riderTypeWrap: {
    marginBottom: 12,
  },
  riderTypeLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  riderTypeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  riderTypeBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  riderTypeBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
