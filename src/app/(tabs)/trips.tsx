import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
import { ArrowDown, ArrowUp, Camera, CheckCircle2, Fuel, Globe, Lock, MapPin, Pencil, Plus, Trash2, UserCheck, Users, X } from 'lucide-react-native';
import {
  DatePickerField,
  formatBrDate,
  TimePickerField,
} from '../../components/DateTimePickerField';
import { LocationPickerField } from '../../components/LocationPickerField';
import { ParticipantsPreview } from '../../components/ParticipantsPreview';
import {
  parseCostAmount,
  TripOptionalDetailsSection,
  TripPaymentAndPeriodBanner,
} from '../../components/TripOptionalDetailsSection';
import { useApp } from '../../contexts/AppContext';
import {
  formatCurrencyBr,
  formatRiderLabel,
  isConfirmationClosed,
  MAX_TRIP_PHOTOS,
  toImageSource,
  TRIP_STYLE_LABELS,
  Trip,
  TripScope,
  TripStatus,
  TripStyle,
  TripWaypoint,
} from '../../types/models';
import { estimateTripFuelCost } from '../../utils/fuelCost';
import { calculateMultiStopRouteFromTeresina } from '../../utils/routing';

export default function TripsScreen() {
  const {
    colors,
    visibleTrips,
    riders,
    currentUser,
    fuelPrefs,
    isLeader,
    addTrip,
    updateTrip,
    deleteTrip,
    markTripCompleted,
    toggleTripVisibility,
    toggleTripParticipation,
    toggleParticipantPaid,
    addTripPhotos,
  } = useApp();
  const [modalVisible, setModalVisible] = useState(false);
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [uploadingTripId, setUploadingTripId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('');
  const [latitude, setLatitude] = useState<number | undefined>(undefined);
  const [longitude, setLongitude] = useState<number | undefined>(undefined);
  const [extraStops, setExtraStops] = useState<TripWaypoint[]>([]);
  const [draftPhotos, setDraftPhotos] = useState<{ uri: string; mimeType?: string }[]>([]);
  const [tripDate, setTripDate] = useState('2027-02-20');
  const [returnDate, setReturnDate] = useState('2027-02-20');
  const [meetingTime, setMeetingTime] = useState('06:00');
  const [meetingPoint, setMeetingPoint] = useState('');
  const [meetingLatitude, setMeetingLatitude] = useState<number | undefined>(undefined);
  const [meetingLongitude, setMeetingLongitude] = useState<number | undefined>(undefined);
  const [tripStyle, setTripStyle] = useState<TripStyle>('bate_e_volta');
  const [distanceKm, setDistanceKm] = useState('');
  const [calculatingKm, setCalculatingKm] = useState(false);
  const [status, setStatus] = useState<TripStatus>('planned');
  const [scope, setScope] = useState<TripScope>('solo');
  const [isPublic, setIsPublic] = useState(true);
  const [description, setDescription] = useState('');
  const [confirmationStartDate, setConfirmationStartDate] = useState('');
  const [confirmationEndDate, setConfirmationEndDate] = useState('');
  const [costAmountText, setCostAmountText] = useState('');
  const [costDescription, setCostDescription] = useState('');
  const [paymentDeadline, setPaymentDeadline] = useState('');

  const recalcRouteKm = async (
    mainLat: number | undefined,
    mainLng: number | undefined,
    stops: TripWaypoint[],
    originLat: number | undefined = meetingLatitude,
    originLng: number | undefined = meetingLongitude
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
        const customOrigin =
          typeof originLat === 'number' && typeof originLng === 'number'
            ? { latitude: originLat, longitude: originLng }
            : null;
        const route = await calculateMultiStopRouteFromTeresina(validStops, customOrigin);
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

  const resetForm = () => {
    setEditingTripId(null);
    setTitle('');
    setDestination('');
    setLatitude(undefined);
    setLongitude(undefined);
    setExtraStops([]);
    setDraftPhotos([]);
    setTripDate('2027-02-20');
    setReturnDate('2027-02-20');
    setMeetingTime('06:00');
    setMeetingPoint('');
    setMeetingLatitude(undefined);
    setMeetingLongitude(undefined);
    setTripStyle('bate_e_volta');
    setDistanceKm('');
    setStatus('planned');
    setScope('solo');
    setIsPublic(true);
    setDescription('');
    setConfirmationStartDate('');
    setConfirmationEndDate('');
    setCostAmountText('');
    setCostDescription('');
    setPaymentDeadline('');
  };

  const openCreateModal = () => {
    resetForm();
    setModalVisible(true);
  };

  const openEditModal = (trip: Trip) => {
    setEditingTripId(trip.id);
    setTitle(trip.title);
    setDestination(trip.destination_name);
    setLatitude(trip.latitude ?? undefined);
    setLongitude(trip.longitude ?? undefined);
    setExtraStops(trip.waypoints ? [...trip.waypoints] : []);
    setDraftPhotos([]);
    setTripDate(trip.trip_date || '2027-02-20');
    setReturnDate(trip.return_date || trip.trip_date || '2027-02-20');
    setMeetingTime(trip.meeting_time || '06:00');
    setMeetingPoint(trip.meeting_point || '');
    const mLat = typeof trip.meeting_latitude === 'number' ? trip.meeting_latitude : undefined;
    const mLng = typeof trip.meeting_longitude === 'number' ? trip.meeting_longitude : undefined;
    setMeetingLatitude(mLat);
    setMeetingLongitude(mLng);
    setTripStyle(trip.trip_style ?? 'bate_e_volta');
    setDistanceKm(trip.distance_km ? String(trip.distance_km) : '');
    setStatus(trip.status);
    setScope(trip.scope);
    setIsPublic(trip.is_public);
    setDescription(trip.description || '');
    setConfirmationStartDate(trip.confirmation_start_date || '');
    setConfirmationEndDate(trip.confirmation_end_date || '');
    setCostAmountText(
      trip.cost_amount && Number(trip.cost_amount) > 0
        ? String(trip.cost_amount).replace('.', ',')
        : ''
    );
    setCostDescription(trip.cost_description || '');
    setPaymentDeadline(trip.payment_deadline || '');
    setModalVisible(true);
    if (typeof trip.latitude === 'number' && typeof trip.longitude === 'number') {
      recalcRouteKm(trip.latitude, trip.longitude, trip.waypoints ?? [], mLat, mLng);
    }
  };

  const handleSaveTrip = async () => {
    if (!title.trim() || !destination.trim() || !tripDate.trim()) {
      const msg = 'Preencha título, destino e data da viagem.';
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

    const payload = {
      title: title.trim(),
      destination_name: destination.trim(),
      latitude,
      longitude,
      waypoints: extraStops.filter((s) => s.name.trim() !== ''),
      initialPhotos:
        status === 'completed' && draftPhotos.length > 0 ? draftPhotos : undefined,
      trip_date: tripDate,
      return_date: returnDate || undefined,
      meeting_time: status === 'planned' ? meetingTime : undefined,
      meeting_point: meetingPoint.trim() || undefined,
      meeting_latitude: meetingLatitude ?? null,
      meeting_longitude: meetingLongitude ?? null,
      trip_style: tripStyle,
      distance_km: Number(distanceKm) || 0,
      status,
      scope,
      is_public: isPublic,
      description: description.trim() || undefined,
      confirmation_start_date:
        status === 'planned' && confirmationStartDate ? confirmationStartDate : null,
      confirmation_end_date:
        status === 'planned' && confirmationEndDate ? confirmationEndDate : null,
      cost_amount: parsedCost > 0 ? parsedCost : null,
      cost_description: parsedCost > 0 ? costDescription.trim() : null,
      payment_deadline:
        parsedCost > 0 && paymentDeadline ? paymentDeadline : null,
    };

    if (editingTripId) {
      await updateTrip(editingTripId, payload);
    } else {
      await addTrip(payload);
    }

    resetForm();
    setModalVisible(false);
  };

  const confirmDeleteTrip = (trip: Trip) => {
    const label = `"${trip.title}"`;
    if (Platform.OS === 'web') {
      if (window.confirm(`Deseja realmente excluir a viagem ${label}?`)) {
        deleteTrip(trip.id);
      }
      return;
    }
    Alert.alert(
      'Excluir Viagem',
      `Deseja realmente excluir a viagem ${label}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: () => deleteTrip(trip.id),
        },
      ]
    );
  };

  const confirmMarkCompleted = (trip: Trip) => {
    const msg =
      `Confirmar "${trip.title}" como REALIZADA? Depois disso, apenas líderes poderão excluir esta viagem.`;
    if (Platform.OS === 'web') {
      if (window.confirm(msg)) markTripCompleted(trip.id);
      return;
    }
    Alert.alert('Confirmar Viagem Realizada', msg, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Confirmar', onPress: () => markTripCompleted(trip.id) },
    ]);
  };

  const handleAddProofPhotos = async (tripId: string, currentCount: number) => {
    const remaining = MAX_TRIP_PHOTOS - currentCount;
    if (remaining <= 0) {
      const msg = `Esta viagem já atingiu o limite de ${MAX_TRIP_PHOTOS} fotos.`;
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert('Limite atingido', msg);
      return;
    }

    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        const msg = 'Libere o acesso à galeria para anexar fotos da viagem.';
        if (Platform.OS === 'web') window.alert(msg);
        else Alert.alert('Permissão negada', msg);
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        quality: 0.65,
      });

      if (result.canceled || !result.assets?.length) return;

      setUploadingTripId(tripId);
      await addTripPhotos(
        tripId,
        result.assets.map((a) => ({ uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg' }))
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao enviar fotos.';
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert('Erro', msg);
    } finally {
      setUploadingTripId(null);
    }
  };

  const myId = currentUser?.id ?? '';
  const byDateDesc = (a: Trip, b: Trip) => (b.trip_date || '').localeCompare(a.trip_date || '');

  const myCreatedTrips = visibleTrips
    .filter((t) => myId && t.created_by === myId)
    .sort(byDateDesc);

  const myJoinedTrips = visibleTrips
    .filter(
      (t) =>
        myId &&
        t.created_by !== myId &&
        (t.participant_ids.includes(myId) ||
          (t.pending_participant_ids ?? []).includes(myId))
    )
    .sort(byDateDesc);

  const renderTripCard = (trip: Trip) => {
    const author = riders.find((r) => r.id === trip.created_by);
    const isOwner = trip.created_by === currentUser?.id;
    const canEdit = isOwner || (isLeader && trip.scope === 'group');
    const canDelete =
      trip.status === 'completed'
        ? isLeader
        : isOwner || (isLeader && trip.scope === 'group');
    const statusStyle =
      trip.status === 'completed'
        ? { bg: 'rgba(14, 165, 233, 0.16)', text: '#38BDF8', label: 'Realizada' }
        : trip.status === 'planned'
        ? { bg: 'rgba(245, 158, 11, 0.16)', text: '#FBBF24', label: 'Marcada' }
        : { bg: 'rgba(168, 85, 247, 0.16)', text: '#C084FC', label: 'Intenção' };

    return (
            <View
              key={trip.id}
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.cardTop}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  {trip.title}
                </Text>
                <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}>
                  <Text style={[styles.statusBadgeText, { color: statusStyle.text }]}>
                    {statusStyle.label}
                  </Text>
                </View>
              </View>

              <View style={styles.cardActionsRow}>
                <Pressable
                  onPress={() => isOwner && toggleTripVisibility(trip.id)}
                  style={[styles.visBadge, { backgroundColor: colors.inputBg }]}
                >
                  {trip.is_public ? (
                    <Globe size={13} color={colors.success} />
                  ) : (
                    <Lock size={13} color={colors.warning} />
                  )}
                  <Text style={[styles.visText, { color: colors.textMuted }]}>
                    {trip.is_public ? 'Pública' : 'Privada'}
                  </Text>
                </Pressable>

                {canEdit && (
                  <Pressable
                    onPress={() => openEditModal(trip)}
                    style={[styles.visBadge, { backgroundColor: colors.accentSoft }]}
                  >
                    <Pencil size={13} color={colors.accent} />
                    <Text style={[styles.visText, { color: colors.accent }]}>
                      Editar
                    </Text>
                  </Pressable>
                )}

                {canEdit && trip.status === 'planned' && (
                  <Pressable
                    onPress={() => confirmMarkCompleted(trip)}
                    style={[styles.visBadge, { backgroundColor: 'rgba(14, 165, 233, 0.16)' }]}
                  >
                    <CheckCircle2 size={13} color="#0EA5E9" />
                    <Text style={[styles.visText, { color: '#0EA5E9' }]}>
                      Realizada
                    </Text>
                  </Pressable>
                )}

                {canDelete && (
                  <Pressable
                    onPress={() => confirmDeleteTrip(trip)}
                    style={[styles.visBadge, { backgroundColor: 'rgba(220, 38, 38, 0.14)' }]}
                  >
                    <Trash2 size={13} color={colors.danger} />
                    <Text style={[styles.visText, { color: colors.danger }]}>
                      Excluir
                    </Text>
                  </Pressable>
                )}
              </View>

              <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                {trip.destination_name}
                {(trip.waypoints ?? []).length > 0
                  ? ` → ${trip.waypoints!.map((w) => w.name).join(' → ')}`
                  : ''}{' '}
                • Ida: {formatBrDate(trip.trip_date)}
                {trip.return_date ? ` • Volta: ${formatBrDate(trip.return_date)}` : ''} •{' '}
                {trip.distance_km} km
              </Text>
              <Text style={[styles.cardSub, { color: colors.textSubtle }]}>
                {trip.status === 'completed'
                  ? 'Realizada'
                  : trip.status === 'planned'
                  ? 'Marcada'
                  : 'Intenção'}{' '}
                • {TRIP_STYLE_LABELS[trip.trip_style ?? 'bate_e_volta']} •{' '}
                {trip.scope === 'group' ? 'Viagem Oficial' : 'Solo'} • Por{' '}
                {formatRiderLabel(author)}
              </Text>

              {trip.meeting_point || trip.meeting_time ? (
                <View style={styles.meetingRow}>
                  <MapPin size={12} color={colors.accent} />
                  <Text style={[styles.meetingText, { color: colors.accent }]}>
                    Encontro: {trip.meeting_point || 'A definir'}
                    {trip.meeting_time ? ` às ${trip.meeting_time}` : ''}
                  </Text>
                </View>
              ) : null}

              {trip.description ? (
                <Text style={[styles.cardDesc, { color: colors.textMuted }]}>
                  {trip.description}
                </Text>
              ) : null}

              <TripPaymentAndPeriodBanner
                trip={trip}
                currentUserId={currentUser?.id}
              />

              {trip.photos && trip.photos.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.photosStrip}
                  contentContainerStyle={{ gap: 8 }}
                >
                  {trip.photos.map((photoUrl, idx) => (
                    <Image
                      key={`${trip.id}-photo-${idx}`}
                      source={toImageSource(photoUrl)}
                      style={styles.tripPhoto}
                    />
                  ))}
                </ScrollView>
              )}

              {trip.status === 'completed' &&
                (trip.photos?.length ?? 0) < MAX_TRIP_PHOTOS && (
                <Pressable
                  onPress={() => handleAddProofPhotos(trip.id, trip.photos?.length ?? 0)}
                  disabled={uploadingTripId === trip.id}
                  style={[
                    styles.proofBtn,
                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                  ]}
                >
                  {uploadingTripId === trip.id ? (
                    <ActivityIndicator size="small" color={colors.accent} />
                  ) : (
                    <Camera size={14} color={colors.accent} />
                  )}
                  <Text style={[styles.proofBtnText, { color: colors.text }]}>
                    {uploadingTripId === trip.id
                      ? 'Comprimindo e enviando...'
                      : `Adicionar Fotos (${trip.photos?.length ?? 0}/${MAX_TRIP_PHOTOS})`}
                  </Text>
                </Pressable>
              )}

              {trip.status === 'completed' && currentUser && (
                <View style={[styles.partFooter, { borderTopColor: colors.border }]}>
                  <ParticipantsPreview
                    participantIds={trip.participant_ids}
                    label={`${trip.participant_ids.length} com KM validado`}
                  />

                  {trip.participant_ids.includes(currentUser.id) ? (
                    <View
                      style={[
                        styles.partBtn,
                        { backgroundColor: colors.accentSoft, borderColor: colors.success },
                      ]}
                    >
                      <UserCheck size={14} color={colors.success} />
                      <Text style={[styles.partBtnText, { color: colors.success }]}>
                        KM Validado ✓
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => toggleTripParticipation(trip.id)}
                      style={[
                        styles.partBtn,
                        {
                          backgroundColor: (trip.pending_participant_ids ?? []).includes(
                            currentUser.id
                          )
                            ? colors.accentSoft
                            : colors.accent,
                          borderColor: colors.accent,
                        },
                      ]}
                    >
                      <UserCheck
                        size={14}
                        color={
                          (trip.pending_participant_ids ?? []).includes(currentUser.id)
                            ? colors.accent
                            : '#fff'
                        }
                      />
                      <Text
                        style={[
                          styles.partBtnText,
                          {
                            color: (trip.pending_participant_ids ?? []).includes(
                              currentUser.id
                            )
                              ? colors.accent
                              : '#fff',
                          },
                        ]}
                      >
                        {(trip.pending_participant_ids ?? []).includes(currentUser.id)
                          ? 'Aguardando Liderança'
                          : 'Eu fui (Solicitar KM)'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}

              {trip.status !== 'completed' && (
                <View style={[styles.partFooter, { borderTopColor: colors.border }]}>
                  <ParticipantsPreview
                    participantIds={trip.participant_ids}
                    label={`${trip.participant_ids.length} ${
                      trip.participant_ids.length === 1
                        ? trip.status === 'intention'
                          ? 'com intenção'
                          : 'confirmado'
                        : trip.status === 'intention'
                        ? 'com intenção'
                        : 'confirmados'
                    }`}
                    hasCost={Boolean(trip.cost_amount && Number(trip.cost_amount) > 0)}
                    paidParticipantIds={trip.paid_participant_ids ?? []}
                    canManagePayments={Boolean(isLeader || isOwner)}
                    onTogglePaid={(uid) => toggleParticipantPaid(trip.id, uid)}
                  />

                  {currentUser && (() => {
                    const userIn = trip.participant_ids.includes(currentUser.id);
                    const closed =
                      trip.status === 'planned' && isConfirmationClosed(trip);
                    const blockedNew = !userIn && closed;
                    return (
                      <Pressable
                        disabled={blockedNew}
                        onPress={() => toggleTripParticipation(trip.id)}
                        style={[
                          styles.partBtn,
                          {
                            backgroundColor: blockedNew
                              ? colors.inputBg
                              : userIn
                              ? colors.accentSoft
                              : colors.accent,
                            borderColor: blockedNew ? colors.border : colors.accent,
                          },
                        ]}
                      >
                        <UserCheck
                          size={14}
                          color={
                            blockedNew
                              ? colors.textSubtle
                              : userIn
                              ? colors.accent
                              : '#fff'
                          }
                        />
                        <Text
                          style={[
                            styles.partBtnText,
                            {
                              color: blockedNew
                                ? colors.textSubtle
                                : userIn
                                ? colors.accent
                                : '#fff',
                            },
                          ]}
                        >
                          {blockedNew
                            ? 'Encerrado'
                            : userIn
                            ? trip.status === 'intention'
                              ? 'Intenção Confirmada ✓'
                              : 'Confirmado ✓'
                            : trip.status === 'intention'
                            ? 'Também vou'
                            : 'Confirmar'}
                        </Text>
                      </Pressable>
                    );
                  })()}
                </View>
              )}
            </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          style={[styles.addBtn, { backgroundColor: colors.accent }]}
          onPress={openCreateModal}
        >
          <Plus size={18} color="#fff" />
          <Text style={styles.addBtnText}>Nova Viagem ou Intenção</Text>
        </Pressable>

        <Text style={[styles.sectionHeader, { color: colors.text }]}>
          Viagens Agendadas por Você ({myCreatedTrips.length})
        </Text>
        {myCreatedTrips.length === 0 ? (
          <Text style={[styles.emptySectionText, { color: colors.textSubtle }]}>
            Você ainda não agendou nenhuma viagem ou intenção.
          </Text>
        ) : (
          myCreatedTrips.map(renderTripCard)
        )}

        <Text style={[styles.sectionHeader, { color: colors.text, marginTop: 12 }]}>
          Outras Viagens que Você Participa / Tem Interesse ({myJoinedTrips.length})
        </Text>
        {myJoinedTrips.length === 0 ? (
          <Text style={[styles.emptySectionText, { color: colors.textSubtle }]}>
            Você ainda não marcou interesse ou participação em viagens de outros integrantes.
          </Text>
        ) : (
          myJoinedTrips.map(renderTripCard)
        )}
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
                {editingTripId ? 'Editar Viagem / Intenção' : 'Registrar Viagem / Intenção'}
              </Text>
              <Pressable
                onPress={() => {
                  setModalVisible(false);
                  setEditingTripId(null);
                }}
              >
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
                placeholder="Título (ex: Bate e volta Pedro II)"
                placeholderTextColor={colors.textSubtle}
                value={title}
                onChangeText={setTitle}
              />

              {/* Ponto de Encontro (Opcional — vem primeiro que o endereço da viagem) */}
              <Text style={[styles.label, { color: colors.textMuted, marginBottom: 2 }]}>
                Ponto de Encontro / Saída (opcional)
              </Text>
              <Text style={{ fontSize: 11, color: colors.textSubtle, marginBottom: 6 }}>
                Opcional: marque no mapa para calcular a rota saindo dele (e edite o nome se quiser). Se deixar sem ponto, a rota sai da Padaria Arte Pão.
              </Text>
              <LocationPickerField
                destination={meetingPoint}
                latitude={meetingLatitude}
                longitude={meetingLongitude}
                placeholder="Ex: Posto Shell Frei Serafim (ou escolha no mapa)"
                modalTitle="Toque no mapa para marcar o Ponto de Encontro"
                allowClear
                skipAutoRoute
                onChange={(next) => {
                  const prevLat = meetingLatitude;
                  const prevLng = meetingLongitude;
                  setMeetingPoint(next.destination);
                  setMeetingLatitude(next.latitude);
                  setMeetingLongitude(next.longitude);
                  if (next.latitude !== prevLat || next.longitude !== prevLng) {
                    recalcRouteKm(latitude, longitude, extraStops, next.latitude, next.longitude);
                  }
                }}
              />

              <Text style={[styles.label, { color: colors.textMuted, marginBottom: 2 }]}>
                {typeof meetingLatitude === 'number' && typeof meetingLongitude === 'number'
                  ? `Roteiro da Viagem (saindo de ${meetingPoint.trim() || 'Ponto de Encontro'})`
                  : 'Roteiro da Viagem (saindo da Padaria Arte Pão)'}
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
                  const coordsChanged =
                    next.latitude !== latitude || next.longitude !== longitude;
                  setDestination(next.destination);
                  setLatitude(next.latitude);
                  setLongitude(next.longitude);
                  if (
                    next.calculatedRoundTripKm > 0 ||
                    (coordsChanged &&
                      typeof next.latitude === 'number' &&
                      typeof next.longitude === 'number')
                  ) {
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
                          latitude={stop.latitude || undefined}
                          longitude={stop.longitude || undefined}
                          onChange={(next) => {
                            const updated = extraStops.map((s, i) =>
                              i === idx
                                ? {
                                    name: next.destination,
                                    latitude: next.latitude ?? 0,
                                    longitude: next.longitude ?? 0,
                                  }
                                : s
                            );
                            setExtraStops(updated);
                            if (
                              next.calculatedRoundTripKm > 0 ||
                              ((next.latitude ?? 0) !== stop.latitude ||
                                (next.longitude ?? 0) !== stop.longitude)
                            ) {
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

              <Text style={[styles.label, { color: colors.textMuted }]}>Tipo</Text>
              <View style={styles.rowBtns}>
                {(['planned', 'intention', 'completed'] as TripStatus[]).map((item) => (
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
                      {item === 'intention'
                        ? 'Intenção'
                        : item === 'planned'
                        ? 'Marcada'
                        : 'Realizada'}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={[styles.label, { color: colors.textMuted }]}>Modalidade</Text>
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
                  placeholder="Observações / Roteiro (máx. 500 caracteres)"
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

              {isLeader && (
                <>
                  <Text style={[styles.label, { color: colors.textMuted }]}>Escopo</Text>
                  <View style={styles.rowBtns}>
                    {(['solo', 'group'] as TripScope[]).map((item) => (
                      <Pressable
                        key={item}
                        style={[
                          styles.optBtn,
                          { backgroundColor: colors.inputBg, borderColor: colors.border },
                          scope === item && {
                            backgroundColor: colors.accent,
                            borderColor: colors.accent,
                          },
                        ]}
                        onPress={() => setScope(item)}
                      >
                        <Text
                          style={[
                            styles.optText,
                            { color: scope === item ? '#fff' : colors.text },
                          ]}
                        >
                          {item === 'solo' ? 'Individual' : 'Viagem Oficial'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}

              <View style={styles.switchRow}>
                <Text style={[styles.label, { color: colors.textMuted }]}>
                  Visível para o grupo (Pública)
                </Text>
                <Switch
                  value={isPublic}
                  onValueChange={setIsPublic}
                  trackColor={{ false: '#64748B', true: colors.accent }}
                  thumbColor={isPublic ? '#FFFFFF' : '#E2E8F0'}
                  {...({ activeThumbColor: '#FFFFFF' } as Record<string, unknown>)}
                />
              </View>

              <Pressable
                style={[styles.saveBtn, { backgroundColor: colors.success }]}
                onPress={handleSaveTrip}
              >
                <Text style={styles.saveBtnText}>
                  {editingTripId ? 'Salvar Alterações' : 'Salvar'}
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    paddingVertical: 14,
    marginBottom: 16,
  },
  addBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 10,
  },
  emptySectionText: {
    fontSize: 13,
    marginBottom: 14,
  },
  card: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: '700' },
  cardActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    marginBottom: 4,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  visBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  visText: { fontSize: 11, fontWeight: '600' },
  cardMeta: { fontSize: 13, marginTop: 4 },
  cardSub: { fontSize: 12, marginTop: 4 },
  meetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
  },
  meetingText: { fontSize: 12, fontWeight: '700' },
  cardDesc: { fontSize: 13, marginTop: 8 },
  photosStrip: { marginTop: 10 },
  tripPhoto: { width: 86, height: 64, borderRadius: 8 },
  proofBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  proofBtnText: { fontSize: 12, fontWeight: '700' },
  partFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  partCountRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  partCountText: { fontSize: 12, fontWeight: '700' },
  partBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  partBtnText: { fontSize: 12, fontWeight: '700' },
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
  twoCol: {
    flexDirection: 'row',
    gap: 8,
  },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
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
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
  },
  optText: { fontSize: 12, fontWeight: '700' },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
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
  removeDraftPhoto: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 10,
    padding: 3,
  },
});
