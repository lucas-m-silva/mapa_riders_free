import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ArrowDown, ArrowUp, Ban, Bike, Camera, Check, Fuel, Phone, Plus, Shield, ShieldCheck, Trash2, Unlock, X } from 'lucide-react-native';
import {
  DatePickerField,
  formatBrDate,
  TimePickerField,
} from '../../components/DateTimePickerField';
import { LocationPickerField } from '../../components/LocationPickerField';
import { RiderProfileModal } from '../../components/RiderProfileModal';
import {
  parseCostAmount,
  TripOptionalDetailsSection,
} from '../../components/TripOptionalDetailsSection';
import { METRICS_ADMIN_USER_ID, useApp } from '../../contexts/AppContext';
import {
  formatCurrencyBr,
  formatRiderLabel,
  MAX_TRIP_PHOTOS,
  RiderProfile,
  toImageSource,
  TRIP_STYLE_LABELS,
  TripStatus,
  TripStyle,
  TripWaypoint,
} from '../../types/models';
import { estimateTripFuelCost } from '../../utils/fuelCost';
import { calculateMultiStopRouteFromTeresina } from '../../utils/routing';

export default function LeadersScreen() {
  const {
    colors,
    isLeader,
    currentUser,
    fuelPrefs,
    riders,
    trips,
    blockedDevices,
    addTrip,
    approveTripParticipation,
    rejectTripParticipation,
    approveMember,
    blockMemberAndDevice,
    unblockDevice,
    removeMember,
    toggleLeaderRole,
  } = useApp();

  const pendingMembers = riders.filter((r) => r.approval_status === 'pending');

  const pendingApprovals = trips.flatMap((trip) =>
    (trip.pending_participant_ids ?? []).map((uid) => ({
      trip,
      rider: riders.find((r) => r.id === uid),
      userId: uid,
    }))
  );

  const [modalVisible, setModalVisible] = useState(false);
  const [selectedRider, setSelectedRider] = useState<RiderProfile | null>(null);
  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('');
  const [latitude, setLatitude] = useState<number | undefined>(undefined);
  const [longitude, setLongitude] = useState<number | undefined>(undefined);
  const [extraStops, setExtraStops] = useState<TripWaypoint[]>([]);
  const [draftPhotos, setDraftPhotos] = useState<{ uri: string; mimeType?: string }[]>([]);
  const [tripDate, setTripDate] = useState('2027-02-15');
  const [returnDate, setReturnDate] = useState('2027-02-15');
  const [meetingTime, setMeetingTime] = useState('06:00');
  const [meetingPoint, setMeetingPoint] = useState('');
  const [tripStyle, setTripStyle] = useState<TripStyle>('bate_e_volta');
  const [distanceKm, setDistanceKm] = useState('');
  const [calculatingKm, setCalculatingKm] = useState(false);
  const [status, setStatus] = useState<TripStatus>('planned');
  const [description, setDescription] = useState('');
  const [confirmationStartDate, setConfirmationStartDate] = useState('');
  const [confirmationEndDate, setConfirmationEndDate] = useState('');
  const [costAmountText, setCostAmountText] = useState('');
  const [costDescription, setCostDescription] = useState('');
  const [paymentDeadline, setPaymentDeadline] = useState('');

  if (!isLeader) {
    return (
      <View style={[styles.centerBox, { backgroundColor: colors.bg }]}>
        <Shield size={40} color={colors.textSubtle} />
        <Text style={[styles.restrictedText, { color: colors.textMuted }]}>
          Área restrita aos líderes do grupo Riders Free.
        </Text>
      </View>
    );
  }

  const confirmRemove = (memberId: string, name: string) => {
    const msg = `Desativar ${name}? O usuário perderá o acesso ao app, mas todas as viagens realizadas continuarão salvas no mapa e no histórico.`;
    if (Platform.OS === 'web') {
      if (window.confirm(msg)) {
        removeMember(memberId);
      }
      return;
    }

    Alert.alert('Desativar Integrante', msg, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Desativar',
        style: 'destructive',
        onPress: () => removeMember(memberId),
      },
    ]);
  };

  const recalcRouteKm = async (
    mainLat: number | undefined,
    mainLng: number | undefined,
    stops: TripWaypoint[]
  ) => {
    const validStops: { latitude: number; longitude: number }[] = [];
    if (typeof mainLat === 'number' && typeof mainLng === 'number') {
      validStops.push({ latitude: mainLat, longitude: mainLng });
    }
    stops.forEach((s) => {
      if (s.latitude && s.longitude) {
        validStops.push({ latitude: s.latitude, longitude: s.longitude });
      }
    });
    if (validStops.length > 0) {
      setCalculatingKm(true);
      try {
        const route = await calculateMultiStopRouteFromTeresina(validStops);
        if (route.roundTripKm > 0) setDistanceKm(String(route.roundTripKm));
      } finally {
        setCalculatingKm(false);
      }
    } else {
      setDistanceKm('');
    }
  };

  // Reordena qualquer ponto da rota (0 = parada principal, 1..N = paradas extras)
  const moveRouteStop = (fromIndex: number, direction: -1 | 1) => {
    const allStops: TripWaypoint[] = [
      {
        name: destination,
        latitude: latitude ?? 0,
        longitude: longitude ?? 0,
      },
      ...extraStops,
    ];
    const toIndex = fromIndex + direction;
    if (toIndex < 0 || toIndex >= allStops.length) return;

    const swapped = [...allStops];
    [swapped[fromIndex], swapped[toIndex]] = [swapped[toIndex], swapped[fromIndex]];

    const first = swapped[0];
    const rest = swapped.slice(1);
    setDestination(first.name);
    setLatitude(first.latitude || undefined);
    setLongitude(first.longitude || undefined);
    setExtraStops(rest);
    recalcRouteKm(first.latitude || undefined, first.longitude || undefined, rest);
  };

  const handlePickDraftPhotos = async () => {
    const remaining = MAX_TRIP_PHOTOS - draftPhotos.length;
    if (remaining <= 0) {
      const msg = `Limite máximo de ${MAX_TRIP_PHOTOS} fotos por viagem.`;
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert('Limite atingido', msg);
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.65,
    });
    if (result.canceled || !result.assets?.length) return;
    setDraftPhotos((prev) =>
      [
        ...prev,
        ...result.assets.map((a) => ({
          uri: a.uri,
          mimeType: a.mimeType ?? 'image/jpeg',
        })),
      ].slice(0, MAX_TRIP_PHOTOS)
    );
  };

  const handleCreateGroupTrip = async () => {
    if (!title.trim() || !destination.trim() || !tripDate.trim()) {
      const msg = 'Preencha título, destino e data.';
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert('Campos obrigatórios', msg);
      return;
    }

    const parsedCost = status === 'planned' ? parseCostAmount(costAmountText) : 0;
    if (parsedCost > 0 && !costDescription.trim()) {
      const msg = 'Quando um valor é informado, o motivo da cobrança é obrigatório.';
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert('Motivo obrigatório', msg);
      return;
    }

    await addTrip({
      title: title.trim(),
      destination_name: destination.trim(),
      latitude,
      longitude,
      waypoints: extraStops.filter((s) => s.name.trim() !== ''),
      initialPhotos: status === 'completed' ? draftPhotos : undefined,
      trip_date: tripDate,
      return_date: returnDate || undefined,
      meeting_time: status === 'planned' ? meetingTime : undefined,
      meeting_point: status === 'planned' ? meetingPoint.trim() || undefined : undefined,
      trip_style: tripStyle,
      distance_km: Number(distanceKm) || 0,
      status,
      scope: 'group',
      is_public: true,
      description: description.trim() || undefined,
      confirmation_start_date:
        status === 'planned' && confirmationStartDate ? confirmationStartDate : null,
      confirmation_end_date:
        status === 'planned' && confirmationEndDate ? confirmationEndDate : null,
      cost_amount: parsedCost > 0 ? parsedCost : null,
      cost_description: parsedCost > 0 ? costDescription.trim() : null,
      payment_deadline:
        parsedCost > 0 && paymentDeadline ? paymentDeadline : null,
    });

    setTitle('');
    setDestination('');
    setLatitude(undefined);
    setLongitude(undefined);
    setExtraStops([]);
    setDraftPhotos([]);
    setMeetingPoint('');
    setDistanceKm('');
    setDescription('');
    setConfirmationStartDate('');
    setConfirmationEndDate('');
    setCostAmountText('');
    setCostDescription('');
    setPaymentDeadline('');
    setModalVisible(false);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          style={[styles.groupBtn, { backgroundColor: colors.accent }]}
          onPress={() => setModalVisible(true)}
        >
          <Plus size={18} color="#fff" />
          <Text style={styles.groupBtnText}>Agendar Viagem Oficial</Text>
        </Pressable>

        {pendingMembers.length > 0 && (
          <View style={{ marginBottom: 18 }}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Cadastros Pendentes ({pendingMembers.length})
            </Text>
            {pendingMembers.map((member) => (
              <View
                key={`pending-${member.id}`}
                style={[
                  styles.memberCard,
                  { backgroundColor: colors.card, borderColor: colors.warning },
                ]}
              >
                <View style={styles.memberTop}>
                  <Pressable
                    onPress={() => setSelectedRider(member)}
                    style={styles.memberClickable}
                  >
                    {member.avatar_url ? (
                      <Image
                        source={toImageSource(member.avatar_url)}
                        style={styles.avatar}
                      />
                    ) : (
                      <View
                        style={[
                          styles.avatarFallback,
                          { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                        ]}
                      >
                        <Text style={[styles.avatarInitial, { color: colors.accent }]}>
                          {(member.nickname || member.full_name || '?')[0].toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.memberName, { color: colors.text }]}>
                        {formatRiderLabel(member, true)}
                      </Text>
                      <Text style={[styles.metaText, { color: colors.textMuted, marginTop: 3 }]}>
                        Tel: {member.phone || 'Não informado'}
                      </Text>
                      <Text style={[styles.metaText, { color: colors.textSubtle, marginTop: 2 }]}>
                        Dispositivo: {member.device_id ? member.device_id.slice(0, 14) : 'Web/N/A'}
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.actionsCol}>
                    <Pressable
                      onPress={() => approveMember(member.id)}
                      style={[
                        styles.actionIconBtn,
                        { backgroundColor: colors.accentSoft, borderColor: colors.success },
                      ]}
                    >
                      <Check size={17} color={colors.success} />
                    </Pressable>

                    <Pressable
                      onPress={() => blockMemberAndDevice(member.id)}
                      style={[
                        styles.actionIconBtn,
                        { backgroundColor: colors.inputBg, borderColor: colors.danger },
                      ]}
                    >
                      <Ban size={17} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>
              </View>
            ))}
          </View>
        )}

        {blockedDevices.length > 0 && (
          <View style={{ marginBottom: 18 }}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Dispositivos Bloqueados ({blockedDevices.length})
            </Text>
            {blockedDevices.map((dev) => (
              <View
                key={dev.device_id}
                style={[
                  styles.memberCard,
                  { backgroundColor: colors.card, borderColor: colors.danger },
                ]}
              >
                <View style={styles.memberTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.memberName, { color: colors.text }]}>
                      ID: {dev.device_id}
                    </Text>
                    <Text style={[styles.metaText, { color: colors.textSubtle, marginTop: 2 }]}>
                      {dev.reason || 'Bloqueado pela liderança'}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => unblockDevice(dev.device_id)}
                    style={[
                      styles.actionIconBtn,
                      { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                    ]}
                  >
                    <Unlock size={17} color={colors.accent} />
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        )}

        {pendingApprovals.length > 0 && (
          <View style={{ marginBottom: 18 }}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Solicitações de KM ({pendingApprovals.length})
            </Text>
            {pendingApprovals.map(({ trip, rider, userId }) => (
              <View
                key={`${trip.id}-${userId}`}
                style={[
                  styles.memberCard,
                  { backgroundColor: colors.card, borderColor: colors.accent },
                ]}
              >
                <View style={styles.memberTop}>
                  <Pressable
                    onPress={() => rider && setSelectedRider(rider)}
                    style={styles.memberClickable}
                  >
                    {rider?.avatar_url ? (
                      <Image
                        source={toImageSource(rider.avatar_url)}
                        style={styles.avatar}
                      />
                    ) : (
                      <View
                        style={[
                          styles.avatarFallback,
                          { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                        ]}
                      >
                        <Text style={[styles.avatarInitial, { color: colors.accent }]}>
                          {(rider?.nickname || rider?.full_name || '?')[0].toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.memberName, { color: colors.text }]}>
                        {formatRiderLabel(rider, true)}
                      </Text>
                      <Text style={[styles.metaText, { color: colors.textMuted, marginTop: 3 }]}>
                        Viagem: {trip.title} ({formatBrDate(trip.trip_date)})
                      </Text>
                      <Text style={[styles.metaText, { color: colors.success, fontWeight: '700', marginTop: 2 }]}>
                        +{trip.distance_km.toLocaleString('pt-BR')} km (ida e volta)
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.actionsCol}>
                    <Pressable
                      onPress={() => approveTripParticipation(trip.id, userId)}
                      style={[
                        styles.actionIconBtn,
                        { backgroundColor: colors.accentSoft, borderColor: colors.success },
                      ]}
                    >
                      <Check size={17} color={colors.success} />
                    </Pressable>

                    <Pressable
                      onPress={() => rejectTripParticipation(trip.id, userId)}
                      style={[
                        styles.actionIconBtn,
                        { backgroundColor: colors.inputBg, borderColor: colors.danger },
                      ]}
                    >
                      <X size={17} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>
              </View>
            ))}
          </View>
        )}

        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Membros do Grupo ({riders.length})
        </Text>

        {riders.map((member) => {
          const memberIsLeader =
            member.role === 'leader' && member.id !== METRICS_ADMIN_USER_ID;
          const memberIsInactive = member.approval_status === 'blocked';
          const isSelf = member.id === currentUser?.id;

          return (
            <View
              key={member.id}
              style={[
                styles.memberCard,
                {
                  backgroundColor: colors.card,
                  borderColor: memberIsInactive ? colors.danger : colors.border,
                  opacity: memberIsInactive ? 0.72 : 1,
                },
              ]}
            >
              <View style={styles.memberTop}>
                <Pressable
                  onPress={() => setSelectedRider(member)}
                  style={styles.memberClickable}
                >
                  {member.avatar_url ? (
                    <Image
                      source={toImageSource(member.avatar_url)}
                      style={styles.avatar}
                    />
                  ) : (
                    <View
                      style={[
                        styles.avatarFallback,
                        { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                      ]}
                    >
                      <Text style={[styles.avatarInitial, { color: colors.accent }]}>
                        {(member.nickname || member.full_name || '?')[0].toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <Text style={[styles.memberName, { color: colors.text }]}>
                        {formatRiderLabel(member, true)}
                      </Text>
                      <View
                        style={[
                          styles.roleBadge,
                          {
                            backgroundColor: memberIsLeader
                              ? colors.accentSoft
                              : colors.inputBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.roleText,
                            { color: memberIsLeader ? colors.accent : colors.textSubtle },
                          ]}
                        >
                          {memberIsLeader ? 'Líder' : 'Integrante'}
                        </Text>
                      </View>
                      {member.rider_type === 'mochilinha' && (
                        <View
                          style={[
                            styles.roleBadge,
                            { backgroundColor: 'rgba(168, 85, 247, 0.16)' },
                          ]}
                        >
                          <Text style={[styles.roleText, { color: '#C084FC' }]}>
                            Mochilinha
                          </Text>
                        </View>
                      )}
                      {memberIsInactive && (
                        <View
                          style={[
                            styles.roleBadge,
                            { backgroundColor: 'rgba(220, 38, 38, 0.14)' },
                          ]}
                        >
                          <Text style={[styles.roleText, { color: colors.danger }]}>
                            Desativado
                          </Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.metaRow}>
                      <Phone size={12} color={colors.textSubtle} />
                      <Text style={[styles.metaText, { color: colors.textSubtle }]}>
                        {member.phone || 'Sem telefone'}
                      </Text>
                    </View>

                    <View style={styles.metaRow}>
                      <Bike size={12} color={colors.textSubtle} />
                      <Text style={[styles.metaText, { color: colors.textSubtle }]}>
                        {member.bike_brand
                          ? `${member.bike_brand} ${member.bike_model ?? ''}${member.bike_cc ? ` (${member.bike_cc}cc)` : ''}`
                          : member.bike_model || 'Moto não informada'}
                      </Text>
                    </View>
                  </View>
                </Pressable>

                {!isSelf && (
                  <View style={styles.actionsCol}>
                    <Pressable
                      onPress={() => toggleLeaderRole(member.id)}
                      style={[
                        styles.actionIconBtn,
                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                      ]}
                    >
                      <ShieldCheck
                        size={17}
                        color={memberIsLeader ? colors.accent : colors.textSubtle}
                      />
                    </Pressable>

                    <Pressable
                      onPress={() => confirmRemove(member.id, member.full_name)}
                      style={[
                        styles.actionIconBtn,
                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                      ]}
                    >
                      <Trash2 size={17} color={colors.danger} />
                    </Pressable>
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        statusBarTranslucent
        navigationBarTranslucent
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
                Nova Viagem Oficial do Grupo
              </Text>
              <Pressable onPress={() => setModalVisible(false)}>
                <X size={22} color={colors.textSubtle} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
                placeholder="Título da viagem do grupo"
                placeholderTextColor={colors.textSubtle}
                value={title}
                onChangeText={setTitle}
              />

              <Text style={[styles.label, { color: colors.textMuted, marginBottom: 2 }]}>
                Roteiro da Viagem (saindo da Padaria Arte Pão)
              </Text>
              <Text style={{ fontSize: 11, color: colors.textSubtle, marginBottom: 8 }}>
                Coloque na ordem do trajeto. Use ↑ ↓ para mudar a sequência.
              </Text>

              <View style={styles.stopHeaderRow}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accent }}>
                  {extraStops.length === 0
                    ? '1º Destino Final'
                    : '1ª Parada (no caminho)'}
                </Text>
                {extraStops.length > 0 && (
                  <Pressable
                    onPress={() => moveRouteStop(0, 1)}
                    style={[styles.reorderBtn, { borderColor: colors.border, backgroundColor: colors.inputBg }]}
                  >
                    <ArrowDown size={13} color={colors.accent} />
                  </Pressable>
                )}
              </View>
              <LocationPickerField
                destination={destination}
                latitude={latitude}
                longitude={longitude}
                onChange={(next) => {
                  setDestination(next.destination);
                  setLatitude(next.latitude);
                  setLongitude(next.longitude);
                  if (next.calculatedRoundTripKm > 0) {
                    recalcRouteKm(next.latitude, next.longitude, extraStops);
                  }
                }}
              />

              {extraStops.map((stop, idx) => {
                const isLast = idx === extraStops.length - 1;
                return (
                  <View key={`stop-${idx}`}>
                    <View style={styles.stopHeaderRow}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accent }}>
                        {isLast
                          ? `${idx + 2}ª Parada (Destino Final)`
                          : `${idx + 2}ª Parada`}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <Pressable
                          onPress={() => moveRouteStop(idx + 1, -1)}
                          style={[styles.reorderBtn, { borderColor: colors.border, backgroundColor: colors.inputBg }]}
                        >
                          <ArrowUp size={13} color={colors.accent} />
                        </Pressable>
                        {!isLast && (
                          <Pressable
                            onPress={() => moveRouteStop(idx + 1, 1)}
                            style={[styles.reorderBtn, { borderColor: colors.border, backgroundColor: colors.inputBg }]}
                          >
                            <ArrowDown size={13} color={colors.accent} />
                          </Pressable>
                        )}
                      </View>
                    </View>
                    <View style={styles.extraStopRow}>
                      <View style={{ flex: 1 }}>
                        <LocationPickerField
                          destination={stop.name}
                          latitude={stop.latitude}
                          longitude={stop.longitude}
                          onChange={(next) => {
                            const updated = extraStops.map((s, i) =>
                              i === idx
                                ? {
                                    name: next.destination,
                                    latitude: next.latitude,
                                    longitude: next.longitude,
                                  }
                                : s
                            );
                            setExtraStops(updated);
                            if (next.calculatedRoundTripKm > 0) {
                              recalcRouteKm(latitude, longitude, updated);
                            }
                          }}
                        />
                      </View>
                      <Pressable
                        onPress={() => {
                          const updated = extraStops.filter((_, i) => i !== idx);
                          setExtraStops(updated);
                          recalcRouteKm(latitude, longitude, updated);
                        }}
                        style={styles.removeStopBtn}
                      >
                        <Trash2 size={16} color={colors.danger} />
                      </Pressable>
                    </View>
                  </View>
                );
              })}

              <Pressable
                onPress={() =>
                  setExtraStops((prev) => [
                    ...prev,
                    { name: '', latitude: 0, longitude: 0 },
                  ])
                }
                style={[
                  styles.addStopBtn,
                  { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                ]}
              >
                <Plus size={14} color={colors.accent} />
                <Text style={[styles.addStopText, { color: colors.accent }]}>
                  Adicionar {extraStops.length + 2}ª Parada / Destino
                </Text>
              </Pressable>

              <View style={styles.rowBtns}>
                {(['planned', 'completed'] as TripStatus[]).map((item) => (
                  <Pressable
                    key={item}
                    style={[
                      styles.optBtn,
                      { backgroundColor: colors.inputBg, borderColor: colors.border },
                      status === item && {
                        backgroundColor: colors.accent,
                        borderColor: colors.accent,
                      },
                    ]}
                    onPress={() => setStatus(item)}
                  >
                    <Text
                      style={[
                        styles.optText,
                        { color: status === item ? '#fff' : colors.text },
                      ]}
                    >
                      {item === 'planned' ? 'Marcada (Notifica Grupo)' : 'Já Realizada'}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.styleGrid}>
                {(Object.keys(TRIP_STYLE_LABELS) as TripStyle[]).map((st) => (
                  <Pressable
                    key={st}
                    style={[
                      styles.styleChip,
                      { backgroundColor: colors.inputBg, borderColor: colors.border },
                      tripStyle === st && {
                        backgroundColor: colors.accent,
                        borderColor: colors.accent,
                      },
                    ]}
                    onPress={() => setTripStyle(st)}
                  >
                    <Text
                      style={[
                        styles.optText,
                        { color: tripStyle === st ? '#fff' : colors.text },
                      ]}
                    >
                      {TRIP_STYLE_LABELS[st]}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <DatePickerField
                    label="Data da Viagem (Ida)"
                    value={tripDate}
                    onChange={setTripDate}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <DatePickerField
                    label="Data da Volta"
                    value={returnDate}
                    onChange={setReturnDate}
                  />
                </View>
              </View>

              {status === 'planned' && (
                <>
                  <TimePickerField
                    label="Horário do Ponto de Encontro"
                    value={meetingTime}
                    onChange={setMeetingTime}
                  />
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                    placeholder="Ponto de encontro (ex: Posto Shell Frei Serafim)"
                    placeholderTextColor={colors.textSubtle}
                    value={meetingPoint}
                    onChangeText={setMeetingPoint}
                  />
                  <TripOptionalDetailsSection
                    confirmationStartDate={confirmationStartDate}
                    onChangeConfirmationStart={setConfirmationStartDate}
                    confirmationEndDate={confirmationEndDate}
                    onChangeConfirmationEnd={setConfirmationEndDate}
                    costAmountText={costAmountText}
                    onChangeCostAmountText={setCostAmountText}
                    costDescription={costDescription}
                    onChangeCostDescription={setCostDescription}
                    paymentDeadline={paymentDeadline}
                    onChangePaymentDeadline={setPaymentDeadline}
                  />
                </>
              )}

              <View
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.border,
                    paddingVertical: 11,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSubtle }}>
                  Distância total estimada (ida e volta)
                </Text>
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: '800',
                    color: distanceKm ? colors.accent : colors.textSubtle,
                    marginTop: 2,
                  }}
                >
                  {calculatingKm
                    ? 'Calculando rota automática...'
                    : distanceKm
                    ? `${Number(distanceKm).toLocaleString('pt-BR')} km (ida e volta)`
                    : 'Selecione o destino ou paradas acima para calcular'}
                </Text>
                {!calculatingKm && Number(distanceKm) > 0 && (() => {
                  const est = estimateTripFuelCost(Number(distanceKm), currentUser, fuelPrefs);
                  if (est.isElectric || est.primaryCost <= 0) return null;
                  return (
                    <View
                      style={{
                        marginTop: 8,
                        paddingTop: 8,
                        borderTopWidth: 1,
                        borderTopColor: colors.border,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <Fuel size={15} color={colors.success} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                          Combustível estimado (ida/volta): ~{formatCurrencyBr(est.primaryCost)}
                        </Text>
                        <Text style={{ fontSize: 11, color: colors.textSubtle, marginTop: 1 }}>
                          {est.primaryLiters.toFixed(1).replace('.', ',')} L de {est.primaryFuelLabel} ({est.preferredFuel === 'ethanol' ? est.ethanolKmPerL : est.gasolineKmPerL} km/L)
                          {est.isFlex && est.ethanolCost !== null
                            ? est.preferredFuel === 'ethanol'
                              ? ` • Gasolina: ~${formatCurrencyBr(est.gasolineCost)}`
                              : ` • Etanol: ~${formatCurrencyBr(est.ethanolCost)}`
                            : ''}
                        </Text>
                      </View>
                    </View>
                  );
                })()}
              </View>

              <View>
                <TextInput
                  style={[
                    styles.input,
                    {
                      height: 82,
                      textAlignVertical: 'top',
                      backgroundColor: colors.inputBg,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                  placeholder="Observações e roteiro (máx. 500 caracteres)"
                  placeholderTextColor={colors.textSubtle}
                  multiline
                  maxLength={500}
                  value={description}
                  onChangeText={setDescription}
                />
                <Text style={[styles.charCounter, { color: colors.textSubtle }]}>
                  {description.length}/500
                </Text>
              </View>

              {status === 'completed' && (
                <View style={{ marginBottom: 12 }}>
                  <Pressable
                    onPress={handlePickDraftPhotos}
                    style={[
                      styles.addStopBtn,
                      { backgroundColor: colors.inputBg, borderColor: colors.border },
                    ]}
                  >
                    <Camera size={15} color={colors.accent} />
                    <Text style={[styles.addStopText, { color: colors.text }]}>
                      Adicionar Fotos ({draftPhotos.length}/{MAX_TRIP_PHOTOS})
                    </Text>
                  </Pressable>
                  {draftPhotos.length > 0 && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {draftPhotos.map((p, idx) => (
                        <View key={`draft-${idx}`} style={{ position: 'relative' }}>
                          <Image source={{ uri: p.uri }} style={styles.tripPhoto} />
                          <Pressable
                            onPress={() =>
                              setDraftPhotos((prev) => prev.filter((_, i) => i !== idx))
                            }
                            style={styles.removeDraftPhoto}
                          >
                            <X size={12} color="#fff" />
                          </Pressable>
                        </View>
                      ))}
                    </ScrollView>
                  )}
                </View>
              )}

              <Pressable
                style={[styles.saveBtn, { backgroundColor: colors.success }]}
                onPress={handleCreateGroupTrip}
              >
                <Text style={styles.saveBtnText}>Publicar Viagem Oficial</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <RiderProfileModal
        rider={selectedRider}
        visible={Boolean(selectedRider)}
        onClose={() => setSelectedRider(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  restrictedText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  groupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    paddingVertical: 14,
    marginBottom: 18,
  },
  groupBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  sectionTitle: { fontSize: 16, fontWeight: '800', marginBottom: 10 },
  memberCard: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  memberTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  memberClickable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  avatarFallback: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 17,
    fontWeight: '800',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  memberName: { fontSize: 15, fontWeight: '700' },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  roleText: { fontSize: 11, fontWeight: '700' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  metaText: { fontSize: 12 },
  actionsCol: { gap: 8 },
  actionIconBtn: {
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    maxHeight: '88%',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  input: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
    borderWidth: 1,
  },
  charCounter: {
    fontSize: 11,
    textAlign: 'right',
    marginTop: -6,
    marginBottom: 10,
  },
  twoCol: { flexDirection: 'row', gap: 8 },
  rowBtns: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  styleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  styleChip: {
    width: '48%',
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
  },
  optBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
  },
  optText: { fontSize: 12, fontWeight: '700' },
  saveBtn: {
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  extraStopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  stopHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  reorderBtn: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
  },
  removeStopBtn: { paddingTop: 12, paddingHorizontal: 4 },
  addStopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  addStopText: { fontSize: 12, fontWeight: '700' },
  tripPhoto: { width: 86, height: 64, borderRadius: 8 },
  removeDraftPhoto: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 10,
    padding: 3,
  },
});
