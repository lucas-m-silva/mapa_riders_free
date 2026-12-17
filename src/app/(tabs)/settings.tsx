import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Bell,
  BellOff,
  Bike,
  Camera,
  ChevronRight,
  Eye,
  FileText,
  Fuel,
  Image as ImageIcon,
  LogOut,
  Pencil,
  Phone,
  RotateCcw,
  Save,
  Shield,
  Trash2,
  User,
  X,
} from 'lucide-react-native';
import { BikeSelector } from '../../components/BikeSelector';
import { useApp } from '../../contexts/AppContext';
import {
  DEFAULT_ETHANOL_PRICE,
  DEFAULT_GASOLINE_PRICE,
} from '../../data/motorcycleMaintenanceDb';
import { formatCurrencyBr, formatRiderLabel, RiderType, toImageSource } from '../../types/models';
import { resolveFuelPreferences } from '../../utils/fuelCost';

export default function SettingsScreen() {
  const {
    currentUser,
    riders,
    isLeader,
    presentationMode,
    setPresentationMode,
    notificationPrefs,
    updateNotificationPrefs,
    fuelPrefs,
    updateFuelPrefs,
    signOut,
    colors,
    updateContactInfo,
    updateAvatar,
    updateCoverPhoto,
  } = useApp();

  const [followModalOpen, setFollowModalOpen] = useState(false);
  const otherRiders = riders.filter((r) => r.id !== currentUser?.id);
  const mutedIds = notificationPrefs.mutedRiderIds ?? [];
  const followedCount = otherRiders.filter((r) => !mutedIds.includes(r.id)).length;

  const toggleFollowRider = (riderId: string) => {
    const isMuted = mutedIds.includes(riderId);
    const nextMuted = isMuted
      ? mutedIds.filter((id) => id !== riderId)
      : [...mutedIds, riderId];
    updateNotificationPrefs({ mutedRiderIds: nextMuted });
  };

  const [phone, setPhone] = useState(currentUser?.phone ?? '');
  const [riderType, setRiderType] = useState<RiderType>(
    currentUser?.rider_type === 'mochilinha' ? 'mochilinha' : 'piloto'
  );
  const [bikeBrand, setBikeBrand] = useState(currentUser?.bike_brand ?? '');
  const [bikeModel, setBikeModel] = useState(currentUser?.bike_model ?? '');
  const [bikeCc, setBikeCc] = useState<number | null>(currentUser?.bike_cc ?? null);
  const [bikeYear, setBikeYear] = useState<number | null>(currentUser?.bike_year ?? null);
  const [saving, setSaving] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState<'avatar' | 'cover' | null>(null);
  const [photoMenuTarget, setPhotoMenuTarget] = useState<'avatar' | 'cover' | null>(null);

  const hasProfileChanges =
    phone.trim() !== (currentUser?.phone ?? '').trim() ||
    riderType !== (currentUser?.rider_type === 'mochilinha' ? 'mochilinha' : 'piloto') ||
    bikeBrand !== (currentUser?.bike_brand ?? '') ||
    bikeModel !== (currentUser?.bike_model ?? '') ||
    (bikeCc ?? null) !== (currentUser?.bike_cc ?? null) ||
    (bikeYear ?? null) !== (currentUser?.bike_year ?? null);

  // Preferências personalizadas de consumo e combustível (baseadas na moto selecionada)
  const resolvedFuel = useMemo(
    () =>
      resolveFuelPreferences(
        { bike_brand: bikeBrand, bike_model: bikeModel, bike_cc: bikeCc },
        fuelPrefs
      ),
    [bikeBrand, bikeModel, bikeCc, fuelPrefs]
  );

  const [gasKmLText, setGasKmLText] = useState(
    String(resolvedFuel.gasolineKmPerL).replace('.', ',')
  );
  const [ethKmLText, setEthKmLText] = useState(
    resolvedFuel.ethanolKmPerL
      ? String(resolvedFuel.ethanolKmPerL).replace('.', ',')
      : ''
  );
  const [gasPriceText, setGasPriceText] = useState(
    resolvedFuel.gasolinePrice.toFixed(2).replace('.', ',')
  );
  const [ethPriceText, setEthPriceText] = useState(
    resolvedFuel.ethanolPrice.toFixed(2).replace('.', ',')
  );
  const [isFlexLocal, setIsFlexLocal] = useState(resolvedFuel.isFlex);
  const [preferredFuelLocal, setPreferredFuelLocal] = useState<'gasoline' | 'ethanol'>(
    resolvedFuel.preferredFuel
  );
  const [savingFuel, setSavingFuel] = useState(false);

  useEffect(() => {
    setGasKmLText(String(resolvedFuel.gasolineKmPerL).replace('.', ','));
    setEthKmLText(
      resolvedFuel.ethanolKmPerL
        ? String(resolvedFuel.ethanolKmPerL).replace('.', ',')
        : String(Number((resolvedFuel.gasolineKmPerL * 0.7).toFixed(1))).replace('.', ',')
    );
    setGasPriceText(resolvedFuel.gasolinePrice.toFixed(2).replace('.', ','));
    setEthPriceText(resolvedFuel.ethanolPrice.toFixed(2).replace('.', ','));
    setIsFlexLocal(resolvedFuel.isFlex);
    setPreferredFuelLocal(resolvedFuel.preferredFuel);
  }, [resolvedFuel]);

  const parseDecimal = (raw: string): number => {
    const n = Number(raw.replace(',', '.').replace(/[^\d.]/g, ''));
    return Number.isFinite(n) ? n : 0;
  };

  const liveGasKmL = parseDecimal(gasKmLText);
  const liveEthKmL = parseDecimal(ethKmLText);
  const liveGasPrice = parseDecimal(gasPriceText);
  const liveEthPrice = parseDecimal(ethPriceText);

  const hasFuelChanges =
    Math.abs(liveGasKmL - resolvedFuel.gasolineKmPerL) > 0.01 ||
    Math.abs(liveGasPrice - resolvedFuel.gasolinePrice) > 0.005 ||
    isFlexLocal !== resolvedFuel.isFlex ||
    preferredFuelLocal !== resolvedFuel.preferredFuel ||
    (isFlexLocal &&
      (Math.abs(liveEthKmL - (resolvedFuel.ethanolKmPerL ?? 0)) > 0.01 ||
        Math.abs(liveEthPrice - resolvedFuel.ethanolPrice) > 0.005));

  const handleSaveFuelPrefs = async () => {
    if (resolvedFuel.spec.coolingType === 'electric') return;
    if (liveGasKmL <= 0 || liveGasPrice <= 0) {
      showAlert('Valores inválidos', 'Informe consumo (km/L) e preço da gasolina maiores que zero.');
      return;
    }
    if (isFlexLocal && (liveEthKmL <= 0 || liveEthPrice <= 0)) {
      showAlert('Valores inválidos', 'Informe consumo (km/L) e preço do etanol maiores que zero.');
      return;
    }

    setSavingFuel(true);
    try {
      const defaultGasKm = resolvedFuel.spec.gasolineKmPerL || 28;
      const defaultEthKm =
        resolvedFuel.spec.ethanolKmPerL ?? Number((defaultGasKm * 0.7).toFixed(1));
      await updateFuelPrefs({
        gasolineKmPerL: Math.abs(liveGasKmL - defaultGasKm) < 0.01 ? null : Number(liveGasKmL.toFixed(1)),
        ethanolKmPerL: isFlexLocal
          ? Math.abs(liveEthKmL - defaultEthKm) < 0.01
            ? null
            : Number(liveEthKmL.toFixed(1))
          : null,
        gasolinePrice: Number(liveGasPrice.toFixed(2)),
        ethanolPrice: Number((liveEthPrice || DEFAULT_ETHANOL_PRICE).toFixed(2)),
        preferredFuel: isFlexLocal ? preferredFuelLocal : 'gasoline',
        isFlexOverride: isFlexLocal === resolvedFuel.spec.isFlex ? null : isFlexLocal,
      });
      showAlert('Salvo', 'Consumo e preços de combustível salvos na sua conta!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar combustível.';
      showAlert('Erro', msg);
    } finally {
      setSavingFuel(false);
    }
  };

  const showAlert = (title: string, msg: string) => {
    if (Platform.OS === 'web') window.alert(`${title}: ${msg}`);
    else Alert.alert(title, msg);
  };

  const pickImage = async (source: 'camera' | 'gallery') => {
    const target = photoMenuTarget;
    setPhotoMenuTarget(null);
    if (!target) return;

    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showAlert('Permissão negada', 'Libere o acesso à câmera para tirar uma foto.');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          showAlert('Permissão negada', 'Libere o acesso à galeria para escolher uma foto.');
          return;
        }
      }

      const isAvatar = target === 'avatar';
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              allowsEditing: true,
              aspect: isAvatar ? [1, 1] : [16, 9],
              quality: isAvatar ? 0.5 : 0.55,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              allowsEditing: true,
              aspect: isAvatar ? [1, 1] : [16, 9],
              quality: isAvatar ? 0.5 : 0.55,
            });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      setUploadingTarget(target);
      if (isAvatar) {
        await updateAvatar(asset.uri, asset.mimeType ?? 'image/jpeg');
      } else {
        await updateCoverPhoto(asset.uri, asset.mimeType ?? 'image/jpeg');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar foto.';
      showAlert('Erro', msg);
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleRemovePhoto = async () => {
    const target = photoMenuTarget;
    setPhotoMenuTarget(null);
    if (!target) return;

    setUploadingTarget(target);
    try {
      if (target === 'avatar') await updateAvatar(null);
      else await updateCoverPhoto(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao remover foto.';
      showAlert('Erro', msg);
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleSaveProfile = async () => {
    if (!phone.trim()) {
      showAlert('Contato obrigatório', 'Informe um número de contato.');
      return;
    }
    setSaving(true);
    try {
      await updateContactInfo(phone, {
        brand: bikeBrand,
        model: bikeModel,
        cc: bikeCc,
        year: bikeYear,
        riderType,
      });
      showAlert('Salvo', 'Dados de contato e moto atualizados!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar perfil.';
      showAlert('Erro', msg);
    } finally {
      setSaving(false);
    }
  };

  const hasCurrentPhoto =
    photoMenuTarget === 'avatar'
      ? Boolean(currentUser?.avatar_url)
      : Boolean(currentUser?.cover_url);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.bg }]}
      contentContainerStyle={styles.content}
    >
      {/* Card do Perfil com Capa (Moto) + Avatar + Lápis */}
      <View style={[styles.profileCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={[styles.coverContainer, { backgroundColor: colors.inputBg }]}>
          {currentUser?.cover_url ? (
            <Image source={toImageSource(currentUser.cover_url)} style={styles.coverImg} />
          ) : (
            <View style={styles.coverPlaceholder}>
              <Bike size={28} color={colors.textSubtle} />
              <Text style={[styles.coverPlaceholderText, { color: colors.textSubtle }]}>
                Foto de capa da sua moto
              </Text>
            </View>
          )}

          {uploadingTarget === 'cover' && (
            <View style={styles.coverLoading}>
              <ActivityIndicator color="#fff" />
            </View>
          )}

          <Pressable
            onPress={() => setPhotoMenuTarget('cover')}
            style={[styles.pencilBadge, styles.coverPencil, { backgroundColor: colors.accent }]}
          >
            <Pencil size={13} color="#fff" />
          </Pressable>
        </View>

        <View style={styles.profileBody}>
          <View style={styles.avatarWrapper}>
            <View
              style={[
                styles.avatarCircle,
                { backgroundColor: colors.inputBg, borderColor: colors.card },
              ]}
            >
              {uploadingTarget === 'avatar' ? (
                <ActivityIndicator color={colors.accent} />
              ) : currentUser?.avatar_url ? (
                <Image source={toImageSource(currentUser.avatar_url)} style={styles.avatarImg} />
              ) : (
                <User size={34} color={colors.textSubtle} />
              )}
            </View>
            <Pressable
              onPress={() => setPhotoMenuTarget('avatar')}
              style={[styles.pencilBadge, styles.avatarPencil, { backgroundColor: colors.accent }]}
            >
              <Pencil size={12} color="#fff" />
            </Pressable>
          </View>

          <Text style={[styles.name, { color: colors.text }]}>
            {formatRiderLabel(currentUser, true)}
          </Text>

          <View
            style={[
              styles.inputRow,
              { backgroundColor: colors.inputBg, borderColor: colors.border },
            ]}
          >
            <Phone size={16} color={colors.textSubtle} />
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
            year={bikeYear}
            onChange={(next) => {
              setBikeBrand(next.brand);
              setBikeModel(next.model);
              setBikeCc(next.cc);
              if (next.year !== undefined) setBikeYear(next.year);
            }}
          />

          <View style={{ marginBottom: 12 }}>
            <Text style={[styles.meta, { color: colors.textSubtle, marginBottom: 6, fontWeight: '700' }]}>
              Classificação no grupo
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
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
                    style={{
                      flex: 1,
                      paddingVertical: 10,
                      borderRadius: 10,
                      borderWidth: 1,
                      alignItems: 'center',
                      backgroundColor: active ? colors.accent : colors.inputBg,
                      borderColor: active ? colors.accent : colors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active ? '#FFFFFF' : colors.text,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {hasProfileChanges && (
            <Pressable
              style={[styles.saveBtn, { backgroundColor: colors.accent }]}
              onPress={handleSaveProfile}
              disabled={saving}
            >
              <Save size={16} color="#fff" />
              <Text style={styles.saveBtnText}>
                {saving ? 'Salvando...' : 'Salvar Contato e Moto'}
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Consumo & Preços de Combustível (Personalizado por Usuário) */}
      {resolvedFuel.spec.coolingType !== 'electric' && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[styles.rowLeft, { marginBottom: 4 }]}>
            <Fuel size={20} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 0 }]}>
                Consumo & Combustível
              </Text>
              <Text style={[styles.meta, { color: colors.textSubtle }]}>
                Base usada para estimar o custo das suas viagens (ida e volta).
              </Text>
            </View>
          </View>

          <View style={styles.fuelGridRow}>
            <View style={{ flex: 1 }}>
              <View style={styles.fuelLabelRow}>
                <Text style={[styles.fuelLabel, { color: colors.textMuted }]}>
                  Gasolina (km/L)
                </Text>
                {Math.abs(liveGasKmL - (resolvedFuel.spec.gasolineKmPerL || 28)) > 0.01 && (
                  <Pressable
                    onPress={() =>
                      setGasKmLText(
                        String(resolvedFuel.spec.gasolineKmPerL || 28).replace('.', ',')
                      )
                    }
                    hitSlop={6}
                  >
                    <RotateCcw size={13} color={colors.accent} />
                  </Pressable>
                )}
              </View>
              <TextInput
                style={[
                  styles.fuelInput,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
                keyboardType="decimal-pad"
                value={gasKmLText}
                onChangeText={setGasKmLText}
                placeholder="Ex: 26"
                placeholderTextColor={colors.textSubtle}
              />
              <Text style={[styles.fuelHint, { color: colors.textSubtle }]}>
                Padrão moto: {resolvedFuel.spec.gasolineKmPerL} km/L
              </Text>
            </View>

            <View style={{ flex: 1 }}>
              <View style={styles.fuelLabelRow}>
                <Text style={[styles.fuelLabel, { color: colors.textMuted }]}>
                  Preço Gasolina (R$)
                </Text>
                {Math.abs(liveGasPrice - DEFAULT_GASOLINE_PRICE) > 0.005 && (
                  <Pressable
                    onPress={() =>
                      setGasPriceText(DEFAULT_GASOLINE_PRICE.toFixed(2).replace('.', ','))
                    }
                    hitSlop={6}
                  >
                    <RotateCcw size={13} color={colors.accent} />
                  </Pressable>
                )}
              </View>
              <TextInput
                style={[
                  styles.fuelInput,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
                keyboardType="decimal-pad"
                value={gasPriceText}
                onChangeText={setGasPriceText}
                placeholder="6,80"
                placeholderTextColor={colors.textSubtle}
              />
              <Text style={[styles.fuelHint, { color: colors.textSubtle }]}>
                Padrão: R$ 6,80/L
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.rowBetween,
              {
                marginTop: 10,
                paddingTop: 10,
                borderTopWidth: 1,
                borderTopColor: colors.border,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.prefTitle, { color: colors.text, fontSize: 13 }]}>
                Moto Flex (Etanol / Gasolina)
              </Text>
              <Text style={[styles.meta, { color: colors.textSubtle }]}>
                Ativa o campo de consumo e preço do etanol.
              </Text>
            </View>
            <Switch
              value={isFlexLocal}
              onValueChange={(v) => {
                setIsFlexLocal(v);
                if (!v) setPreferredFuelLocal('gasoline');
              }}
              trackColor={{ false: '#64748B', true: colors.accent }}
              thumbColor={isFlexLocal ? '#FFFFFF' : '#E2E8F0'}
              {...({ activeThumbColor: '#FFFFFF' } as Record<string, unknown>)}
            />
          </View>

          {isFlexLocal && (
            <>
              <View style={[styles.fuelGridRow, { marginTop: 10 }]}>
                <View style={{ flex: 1 }}>
                  <View style={styles.fuelLabelRow}>
                    <Text style={[styles.fuelLabel, { color: colors.textMuted }]}>
                      Etanol (km/L)
                    </Text>
                    {Math.abs(
                      liveEthKmL -
                        (resolvedFuel.spec.ethanolKmPerL ??
                          Number((resolvedFuel.spec.gasolineKmPerL * 0.7).toFixed(1)))
                    ) > 0.01 && (
                      <Pressable
                        onPress={() => {
                          const defEth =
                            resolvedFuel.spec.ethanolKmPerL ??
                            Number((resolvedFuel.spec.gasolineKmPerL * 0.7).toFixed(1));
                          setEthKmLText(String(defEth).replace('.', ','));
                        }}
                        hitSlop={6}
                      >
                        <RotateCcw size={13} color={colors.accent} />
                      </Pressable>
                    )}
                  </View>
                  <TextInput
                    style={[
                      styles.fuelInput,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                    keyboardType="decimal-pad"
                    value={ethKmLText}
                    onChangeText={setEthKmLText}
                    placeholder="Ex: 20"
                    placeholderTextColor={colors.textSubtle}
                  />
                  <Text style={[styles.fuelHint, { color: colors.textSubtle }]}>
                    Padrão moto:{' '}
                    {resolvedFuel.spec.ethanolKmPerL ??
                      Number((resolvedFuel.spec.gasolineKmPerL * 0.7).toFixed(1))}{' '}
                    km/L
                  </Text>
                </View>

                <View style={{ flex: 1 }}>
                  <View style={styles.fuelLabelRow}>
                    <Text style={[styles.fuelLabel, { color: colors.textMuted }]}>
                      Preço Etanol (R$)
                    </Text>
                    {Math.abs(liveEthPrice - DEFAULT_ETHANOL_PRICE) > 0.005 && (
                      <Pressable
                        onPress={() =>
                          setEthPriceText(DEFAULT_ETHANOL_PRICE.toFixed(2).replace('.', ','))
                        }
                        hitSlop={6}
                      >
                        <RotateCcw size={13} color={colors.accent} />
                      </Pressable>
                    )}
                  </View>
                  <TextInput
                    style={[
                      styles.fuelInput,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                    keyboardType="decimal-pad"
                    value={ethPriceText}
                    onChangeText={setEthPriceText}
                    placeholder="4,50"
                    placeholderTextColor={colors.textSubtle}
                  />
                  <Text style={[styles.fuelHint, { color: colors.textSubtle }]}>
                    Padrão: R$ 4,50/L
                  </Text>
                </View>
              </View>

              <View style={{ marginTop: 10 }}>
                <Text style={[styles.fuelLabel, { color: colors.textMuted, marginBottom: 6 }]}>
                  Combustível principal nas estimativas
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {(
                    [
                      { key: 'gasoline', label: 'Gasolina' },
                      { key: 'ethanol', label: 'Etanol' },
                    ] as const
                  ).map((opt) => {
                    const active = preferredFuelLocal === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => setPreferredFuelLocal(opt.key)}
                        style={{
                          flex: 1,
                          paddingVertical: 9,
                          borderRadius: 9,
                          borderWidth: 1,
                          alignItems: 'center',
                          backgroundColor: active ? colors.accent : colors.inputBg,
                          borderColor: active ? colors.accent : colors.border,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: '700',
                            color: active ? '#fff' : colors.text,
                          }}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </>
          )}

          {liveGasKmL > 0 && liveGasPrice > 0 && (
            <View
              style={[
                styles.fuelPreviewBox,
                { backgroundColor: colors.inputBg, borderColor: colors.border },
              ]}
            >
              <Text style={{ fontSize: 11, color: colors.textMuted, fontWeight: '600' }}>
                Custo a cada 100 km:{' '}
                <Text style={{ color: colors.accent, fontWeight: '800' }}>
                  {formatCurrencyBr((100 / liveGasKmL) * liveGasPrice)}
                </Text>{' '}
                (Gasolina)
                {isFlexLocal && liveEthKmL > 0 && liveEthPrice > 0
                  ? ` • ${formatCurrencyBr((100 / liveEthKmL) * liveEthPrice)} (Etanol)`
                  : ''}
              </Text>
            </View>
          )}

          {hasFuelChanges && (
            <Pressable
              style={[styles.saveBtn, { backgroundColor: colors.accent, marginTop: 12 }]}
              onPress={handleSaveFuelPrefs}
              disabled={savingFuel}
            >
              <Save size={16} color="#fff" />
              <Text style={styles.saveBtnText}>
                {savingFuel ? 'Salvando...' : 'Salvar Consumo e Combustível'}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      {/* Preferências de Notificação */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={[styles.rowLeft, { marginBottom: 12 }]}>
          <Bell size={20} color={colors.accent} />
          <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 0 }]}>
            Notificações de Viagens
          </Text>
        </View>

        <View style={[styles.rowBetween, styles.prefRow, { borderBottomColor: colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.prefTitle, { color: colors.text }]}>
              Viagens do Grupo Todo
            </Text>
            <Text style={[styles.meta, { color: colors.textSubtle }]}>
              Receber alerta quando um líder agendar viagem do grupo.
            </Text>
          </View>
          <Switch
            value={notificationPrefs.groupTrips}
            onValueChange={(v) => updateNotificationPrefs({ groupTrips: v })}
            trackColor={{ false: '#64748B', true: colors.accent }}
            thumbColor={notificationPrefs.groupTrips ? '#FFFFFF' : '#E2E8F0'}
            {...({ activeThumbColor: '#FFFFFF' } as Record<string, unknown>)}
          />
        </View>

        <View style={[styles.prefRow, { borderBottomColor: colors.border }]}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.prefTitle, { color: colors.text }]}>
                Viagens de Integrantes
              </Text>
              <Text style={[styles.meta, { color: colors.textSubtle }]}>
                Receber alerta quando algum integrante agendar viagem solo.
              </Text>
            </View>
            <Switch
              value={notificationPrefs.memberTrips}
              onValueChange={(v) => updateNotificationPrefs({ memberTrips: v })}
              trackColor={{ false: '#64748B', true: colors.accent }}
              thumbColor={notificationPrefs.memberTrips ? '#FFFFFF' : '#E2E8F0'}
              {...({ activeThumbColor: '#FFFFFF' } as Record<string, unknown>)}
            />
          </View>

          {otherRiders.length > 0 && notificationPrefs.memberTrips && (
            <Pressable
              onPress={() => setFollowModalOpen(true)}
              style={[
                styles.followStrip,
                { backgroundColor: colors.inputBg, borderColor: colors.border },
              ]}
            >
              <View style={styles.avatarStack}>
                {otherRiders.slice(0, 5).map((r, idx) => {
                  const muted = mutedIds.includes(r.id);
                  return (
                    <View
                      key={`mini-${r.id}`}
                      style={[
                        styles.miniAvatarWrap,
                        {
                          marginLeft: idx === 0 ? 0 : -10,
                          borderColor: colors.card,
                        },
                        muted && styles.mutedAvatarWrap,
                      ]}
                    >
                      {r.avatar_url ? (
                        <Image
                          source={toImageSource(r.avatar_url)}
                          style={[
                            styles.miniAvatar,
                            muted &&
                              (Platform.OS === 'web'
                                ? ({ filter: 'grayscale(100%)', opacity: 0.45 } as object)
                                : { opacity: 0.35 }),
                          ]}
                        />
                      ) : (
                        <View
                          style={[
                            styles.miniAvatarFallback,
                            { backgroundColor: muted ? '#475569' : colors.accentSoft },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: '800',
                              color: muted ? '#CBD5E1' : colors.accent,
                            }}
                          >
                            {(r.nickname || r.full_name || '?')[0].toUpperCase()}
                          </Text>
                        </View>
                      )}
                      {muted && <View style={styles.grayscaleScrim} />}
                    </View>
                  );
                })}
                {otherRiders.length > 5 && (
                  <View
                    style={[
                      styles.miniAvatarCount,
                      {
                        marginLeft: -10,
                        borderColor: colors.card,
                        backgroundColor: colors.accentSoft,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: colors.accent }}>
                      +{otherRiders.length - 5}
                    </Text>
                  </View>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.followStripText, { color: colors.textMuted }]}>
                  Seguindo {followedCount} de {otherRiders.length}
                </Text>
                <Text style={[styles.followStripHint, { color: colors.accent }]}>
                  Toque para escolher quem seguir
                </Text>
              </View>
              <ChevronRight size={16} color={colors.textSubtle} />
            </Pressable>
          )}
        </View>

        <View style={[styles.rowBetween, styles.prefRow, { borderBottomColor: 'transparent' }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.prefTitle, { color: colors.text }]}>
              Alertas do Ranking de KM
            </Text>
            <Text style={[styles.meta, { color: colors.textSubtle }]}>
              Receber aviso individual quando outro integrante ultrapassar sua posição.
            </Text>
          </View>
          <Switch
            value={notificationPrefs.rankingAlerts}
            onValueChange={(v) => updateNotificationPrefs({ rankingAlerts: v })}
            trackColor={{ false: '#64748B', true: colors.accent }}
            thumbColor={notificationPrefs.rankingAlerts ? '#FFFFFF' : '#E2E8F0'}
            {...({ activeThumbColor: '#FFFFFF' } as Record<string, unknown>)}
          />
        </View>
      </View>

      {(isLeader || presentationMode) && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.rowBetween}>
            <View style={styles.rowLeft}>
              <Eye size={20} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  Modo Apresentação (Demo)
                </Text>
                <Text style={[styles.meta, { color: colors.textSubtle }]}>
                  Simula integrantes, viagens, intenções e quilometragem.
                </Text>
              </View>
            </View>
            <Switch
              value={presentationMode}
              onValueChange={setPresentationMode}
              trackColor={{ false: '#64748B', true: colors.accent }}
              thumbColor={presentationMode ? '#FFFFFF' : '#E2E8F0'}
              {...({ activeThumbColor: '#FFFFFF' } as Record<string, unknown>)}
            />
          </View>
        </View>
      )}

      {/* Privacidade & Exclusão de Conta (Requisito Google Play Store) */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={[styles.rowLeft, { marginBottom: 10 }]}>
          <Shield size={20} color={colors.accent} />
          <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 0 }]}>
            Privacidade &amp; Conta
          </Text>
        </View>

        <Pressable
          onPress={() => Linking.openURL('https://riders-free.pages.dev/privacidade.html')}
          style={[styles.menuOption, { borderBottomColor: colors.border }]}
        >
          <FileText size={17} color={colors.accent} />
          <Text style={[styles.menuOptionText, { color: colors.text, flex: 1 }]}>
            Política de Privacidade
          </Text>
          <ChevronRight size={16} color={colors.textSubtle} />
        </Pressable>

        <Pressable
          onPress={() => {
            const openDeletion = () => {
              Linking.openURL('https://riders-free.pages.dev/excluir-conta.html');
            };
            if (Platform.OS === 'web') {
              if (
                window.confirm(
                  'Deseja abrir a página de Solicitação de Exclusão de Conta e Dados do Riders Free?'
                )
              ) {
                openDeletion();
              }
            } else {
              Alert.alert(
                'Solicitar Exclusão da Conta',
                'Você será direcionado à página oficial de exclusão de conta e dados do Riders Free. Deseja continuar?',
                [
                  { text: 'Cancelar', style: 'cancel' },
                  { text: 'Continuar', style: 'destructive', onPress: openDeletion },
                ]
              );
            }
          }}
          style={[styles.menuOption, { borderBottomColor: 'transparent' }]}
        >
          <Trash2 size={17} color={colors.danger} />
          <Text style={[styles.menuOptionText, { color: colors.danger, flex: 1 }]}>
            Solicitar Exclusão da Conta e Dados
          </Text>
          <ChevronRight size={16} color={colors.textSubtle} />
        </Pressable>
      </View>

      <Pressable
        style={[styles.logoutBtn, { backgroundColor: colors.danger }]}
        onPress={signOut}
      >
        <LogOut size={18} color="#fff" />
        <Text style={styles.logoutText}>Sair da Conta</Text>
      </Pressable>

      {/* Modal de Opções da Foto (Câmera / Galeria / Remover) */}
      <Modal
        visible={photoMenuTarget !== null}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setPhotoMenuTarget(null)}
        >
          <View
            style={[
              styles.photoModal,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {photoMenuTarget === 'avatar' ? 'Foto de Perfil' : 'Foto de Capa (Moto)'}
              </Text>
              <Pressable onPress={() => setPhotoMenuTarget(null)}>
                <X size={20} color={colors.textSubtle} />
              </Pressable>
            </View>

            <Pressable
              style={[styles.menuOption, { borderBottomColor: colors.border }]}
              onPress={() => pickImage('camera')}
            >
              <Camera size={18} color={colors.accent} />
              <Text style={[styles.menuOptionText, { color: colors.text }]}>
                Tirar Foto (Câmera)
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.menuOption,
                { borderBottomColor: hasCurrentPhoto ? colors.border : 'transparent' },
              ]}
              onPress={() => pickImage('gallery')}
            >
              <ImageIcon size={18} color={colors.accent} />
              <Text style={[styles.menuOptionText, { color: colors.text }]}>
                Escolher da Galeria
              </Text>
            </Pressable>

            {hasCurrentPhoto && (
              <Pressable
                style={[styles.menuOption, { borderBottomColor: 'transparent' }]}
                onPress={handleRemovePhoto}
              >
                <Trash2 size={18} color={colors.danger} />
                <Text style={[styles.menuOptionText, { color: colors.danger }]}>
                  Remover Foto
                </Text>
              </Pressable>
            )}
          </View>
        </Pressable>
      </Modal>
      <Modal
        visible={followModalOpen}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
        onRequestClose={() => setFollowModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.photoModal,
              { backgroundColor: colors.card, borderColor: colors.border, maxHeight: '75%' },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Notificações por Integrante
              </Text>
              <Pressable onPress={() => setFollowModalOpen(false)} hitSlop={8}>
                <X size={20} color={colors.textSubtle} />
              </Pressable>
            </View>
            <Text style={[styles.meta, { color: colors.textSubtle, marginBottom: 10 }]}>
              Todos vêm seguidos automaticamente. Toque em um integrante para silenciar ou voltar a seguir as viagens dele.
            </Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              {otherRiders.map((rider) => {
                const muted = mutedIds.includes(rider.id);
                return (
                  <Pressable
                    key={`follow-${rider.id}`}
                    onPress={() => toggleFollowRider(rider.id)}
                    style={[
                      styles.followRow,
                      { borderBottomColor: colors.border },
                      muted && { opacity: 0.72 },
                    ]}
                  >
                    <View style={styles.followAvatarWrap}>
                      {rider.avatar_url ? (
                        <Image
                          source={toImageSource(rider.avatar_url)}
                          style={[
                            styles.followAvatar,
                            muted &&
                              (Platform.OS === 'web'
                                ? ({ filter: 'grayscale(100%)', opacity: 0.5 } as object)
                                : { opacity: 0.35 }),
                          ]}
                        />
                      ) : (
                        <View
                          style={[
                            styles.followAvatar,
                            styles.miniAvatarFallback,
                            { backgroundColor: muted ? '#475569' : colors.accentSoft },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 16,
                              fontWeight: '800',
                              color: muted ? '#CBD5E1' : colors.accent,
                            }}
                          >
                            {(rider.nickname || rider.full_name || '?')[0].toUpperCase()}
                          </Text>
                        </View>
                      )}
                      {muted && <View style={styles.grayscaleScrimLg} />}
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.followName,
                          { color: muted ? colors.textSubtle : colors.text },
                        ]}
                      >
                        {formatRiderLabel(rider)}
                      </Text>
                      <Text style={[styles.meta, { color: colors.textSubtle }]}>
                        {muted ? 'Silenciado — sem notificações' : 'Seguindo — recebe notificações'}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.followBadge,
                        {
                          backgroundColor: muted ? colors.inputBg : colors.accentSoft,
                          borderColor: muted ? colors.border : colors.accent,
                        },
                      ]}
                    >
                      {muted ? (
                        <BellOff size={14} color={colors.textSubtle} />
                      ) : (
                        <Bell size={14} color={colors.accent} />
                      )}
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '700',
                          color: muted ? colors.textSubtle : colors.accent,
                        }}
                      >
                        {muted ? 'Seguir' : 'Seguindo'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  profileCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  coverContainer: {
    height: 135,
    width: '100%',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  coverImg: { width: '100%', height: '100%' },
  coverPlaceholder: { alignItems: 'center', gap: 6 },
  coverPlaceholderText: { fontSize: 12, fontWeight: '600' },
  coverLoading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pencilBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  coverPencil: {
    position: 'absolute',
    top: 10,
    right: 10,
  },
  profileBody: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  avatarWrapper: {
    marginTop: -40,
    marginBottom: 8,
    width: 82,
    height: 82,
    position: 'relative',
  },
  avatarCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarPencil: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  name: { fontSize: 18, fontWeight: '800', marginBottom: 12 },
  meta: { fontSize: 12, marginTop: 2 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  input: { flex: 1, paddingVertical: 10, fontSize: 14 },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: 4,
  },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  fuelGridRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  fuelLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  fuelLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  fuelInput: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 14,
    fontWeight: '700',
  },
  fuelHint: {
    fontSize: 10,
    marginTop: 3,
  },
  fuelPreviewBox: {
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  prefRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  prefTitle: { fontSize: 14, fontWeight: '700' },
  testNotifBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
    marginTop: 10,
  },
  testNotifText: { fontSize: 13, fontWeight: '700' },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 4,
  },
  logoutText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 24,
  },
  photoModal: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  menuOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  menuOptionText: { fontSize: 14, fontWeight: '600' },
  followStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  avatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  miniAvatarWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    overflow: 'hidden',
    position: 'relative',
  },
  miniAvatarCount: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mutedAvatarWrap: {
    backgroundColor: '#334155',
  },
  miniAvatar: {
    width: '100%',
    height: '100%',
  },
  miniAvatarFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  grayscaleScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(100, 116, 139, 0.45)',
  },
  grayscaleScrimLg: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 21,
    backgroundColor: 'rgba(100, 116, 139, 0.48)',
  },
  followStripText: {
    fontSize: 12,
    fontWeight: '700',
  },
  followStripHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  followRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  followAvatarWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    overflow: 'hidden',
    position: 'relative',
  },
  followAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  followName: {
    fontSize: 14,
    fontWeight: '700',
  },
  followBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
});
