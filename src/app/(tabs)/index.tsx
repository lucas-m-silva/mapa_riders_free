import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Filter,
  Fuel,
  Gauge,
  Navigation,
  UserCheck,
  Users,
  X,
} from 'lucide-react-native';
import { AnimatedNumber } from '../../components/AnimatedNumber';
import { formatBrDate } from '../../components/DateTimePickerField';
import { InteractiveMap } from '../../components/InteractiveMap';
import { ParticipantsPreview } from '../../components/ParticipantsPreview';
import { TripPaymentAndPeriodBanner } from '../../components/TripOptionalDetailsSection';
import { WhatsAppIcon } from '../../components/WhatsAppIcon';
import { useApp } from '../../contexts/AppContext';
import {
  formatCurrencyBr,
  formatRiderLabel,
  isConfirmationClosed,
  toImageSource,
  TRIP_STYLE_LABELS,
  TripStatus,
} from '../../types/models';
import { estimateTripFuelCost } from '../../utils/fuelCost';
import {
  buildGoogleMapsRouteUrl,
  buildWhatsAppUrl,
  calculateMultiStopRouteFromTeresina,
  getTripOrigin,
} from '../../utils/routing';

export default function RidersFreeHomeScreen() {
  const {
    colors,
    presentationMode,
    currentUser,
    fuelPrefs,
    isLeader,
    riders,
    visibleTrips,
    riderStats,
    groupTotalKm,
    selectedRiderFilter,
    setSelectedRiderFilter,
    toggleTripParticipation,
    toggleParticipantPaid,
  } = useApp();

  const [filterOpen, setFilterOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<TripStatus | null>(null);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([]);
  const [calculatedTripKm, setCalculatedTripKm] = useState<number | null>(null);
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);
  const [mapDragging, setMapDragging] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 450, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 55, friction: 9, useNativeDriver: true }),
    ]).start();
  }, []);

  const baseTrips = useMemo(() => {
    if (selectedRiderFilter === 'all') return visibleTrips;
    if (selectedRiderFilter === 'group') {
      return visibleTrips.filter((t) => t.scope === 'group');
    }
    return visibleTrips.filter(
      (t) =>
        t.participant_ids.includes(selectedRiderFilter) ||
        t.created_by === selectedRiderFilter
    );
  }, [visibleTrips, selectedRiderFilter]);

  const mapTrips = useMemo(() => {
    if (!statusFilter) return baseTrips;
    return baseTrips.filter((t) => t.status === statusFilter);
  }, [baseTrips, statusFilter]);

  const completedTrips = useMemo(
    () => mapTrips.filter((t) => t.status === 'completed'),
    [mapTrips]
  );

  const upcomingTrips = useMemo(
    () => mapTrips.filter((t) => t.status === 'planned' || t.status === 'intention'),
    [mapTrips]
  );

  const selectedTrip = useMemo(
    () => visibleTrips.find((t) => t.id === selectedTripId) ?? null,
    [visibleTrips, selectedTripId]
  );

  const selectedAuthor = useMemo(
    () =>
      selectedTrip
        ? riders.find((r) => r.id === selectedTrip.created_by) ?? null
        : null,
    [selectedTrip, riders]
  );

  const selectedFuelEstimate = useMemo(() => {
    if (!selectedTrip) return null;
    const km = calculatedTripKm ?? selectedTrip.distance_km;
    if (!km || km <= 0) return null;
    return estimateTripFuelCost(km, currentUser, fuelPrefs);
  }, [selectedTrip, calculatedTripKm, currentUser, fuelPrefs]);

  const displayedKm = useMemo(() => {
    if (selectedTrip && calculatedTripKm !== null) {
      return calculatedTripKm;
    }
    return mapTrips.reduce((acc, t) => acc + t.distance_km, 0);
  }, [selectedTrip, calculatedTripKm, mapTrips]);

  const kmLabel = useMemo(() => {
    if (selectedTrip) return 'Rota (Ida/Volta)';
    const scopeSuffix =
      selectedRiderFilter === 'all'
        ? 'Grupo Todo'
        : selectedRiderFilter === 'group'
        ? 'Oficiais'
        : 'Integrante';
    if (statusFilter === 'completed') return `KM Realizadas (${scopeSuffix})`;
    if (statusFilter === 'planned') return `KM Marcadas (${scopeSuffix})`;
    if (statusFilter === 'intention') return `KM Intenções (${scopeSuffix})`;
    return `KM Total (${scopeSuffix})`;
  }, [selectedTrip, statusFilter, selectedRiderFilter]);

  const currentFilterLabel = useMemo(() => {
    if (selectedRiderFilter === 'all') return 'Grupo Todo';
    if (selectedRiderFilter === 'group') return 'Viagens Oficiais';
    const rider = riders.find((r) => r.id === selectedRiderFilter);
    return formatRiderLabel(rider);
  }, [selectedRiderFilter, riders]);

  const selectedOrigin = useMemo(
    () => getTripOrigin(selectedTrip),
    [selectedTrip]
  );

  const handleSelectTrip = async (tripId: string) => {
    setSelectedTripId(tripId);
    const trip = visibleTrips.find((t) => t.id === tripId);
    if (
      trip &&
      typeof trip.latitude === 'number' &&
      typeof trip.longitude === 'number'
    ) {
      const stops = [
        { latitude: trip.latitude, longitude: trip.longitude },
        ...(trip.waypoints ?? []).map((w) => ({
          latitude: w.latitude,
          longitude: w.longitude,
        })),
      ];
      const tripOrigin = getTripOrigin(trip);
      const route = await calculateMultiStopRouteFromTeresina(stops, tripOrigin);
      setRouteCoords(route.coordinates);
      setCalculatedTripKm(route.roundTripKm);
    } else if (trip) {
      setRouteCoords([]);
      setCalculatedTripKm(trip.distance_km);
    }
  };

  const clearSelectedTrip = () => {
    setSelectedTripId(null);
    setRouteCoords([]);
    setCalculatedTripKm(null);
  };

  const toggleStatusFilter = (status: TripStatus) => {
    clearSelectedTrip();
    setStatusFilter((prev) => (prev === status ? null : status));
  };

  const selectOption = (value: string) => {
    clearSelectedTrip();
    setSelectedRiderFilter(value);
    setFilterOpen(false);
  };

  const listTrips = statusFilter ? mapTrips : upcomingTrips;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ScrollView
        scrollEnabled={!mapDragging}
        contentContainerStyle={styles.content}
      >
        <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
          {presentationMode && (
            <View
              style={[
                styles.demoBanner,
                { backgroundColor: colors.accentSoft, borderColor: colors.accent },
              ]}
            >
              <Eye size={16} color={colors.accent} />
              <Text style={[styles.demoBannerText, { color: colors.accent }]}>
                Modo Apresentação ativo: dados simulados de integrantes e rotas.
              </Text>
            </View>
          )}

          {/* Seletor fixo no topo (abaixo da barra superior) */}
          <Pressable
            style={[
              styles.topFilterBtn,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={() => setFilterOpen(true)}
          >
            <View style={styles.topFilterLeft}>
              <Filter size={16} color={colors.accent} />
              <Text style={[styles.topFilterText, { color: colors.text }]}>
                {currentFilterLabel}
              </Text>
            </View>
            <ChevronDown size={17} color={colors.textSubtle} />
          </Pressable>

          {/* Indicadores com animação numérica */}
          <View style={styles.kpiGrid}>
            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Gauge size={20} color={colors.success} />
              <AnimatedNumber
                value={displayedKm}
                suffix=" km"
                style={[styles.kpiValue, { color: colors.text }]}
              />
              <Text style={[styles.kpiLabel, { color: colors.textSubtle }]}>
                {kmLabel}
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Navigation size={20} color={colors.blue} />
              <AnimatedNumber
                value={completedTrips.length}
                style={[styles.kpiValue, { color: colors.text }]}
              />
              <Text style={[styles.kpiLabel, { color: colors.textSubtle }]}>
                Realizadas
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Calendar size={20} color={colors.purple} />
              <AnimatedNumber
                value={upcomingTrips.length}
                style={[styles.kpiValue, { color: colors.text }]}
              />
              <Text style={[styles.kpiLabel, { color: colors.textSubtle }]}>
                Próximas Viagens
              </Text>
            </View>
          </View>

          {/* Mapa */}
          <InteractiveMap
            trips={mapTrips}
            selectedTripId={selectedTripId}
            selectedTripCalculatedKm={calculatedTripKm}
            routeCoordinates={routeCoords}
            origin={selectedOrigin}
            onSelectTrip={handleSelectTrip}
            onInteractionChange={setMapDragging}
            height={340}
          />

          {/* Legenda clicável como filtro */}
          <View style={styles.legendFilterRow}>
            <LegendFilterBtn
              color={colors.success}
              label="Realizadas"
              active={statusFilter === 'completed'}
              onPress={() => toggleStatusFilter('completed')}
              colors={colors}
            />
            <LegendFilterBtn
              color={colors.warning}
              label="Marcadas"
              active={statusFilter === 'planned'}
              onPress={() => toggleStatusFilter('planned')}
              colors={colors}
            />
            <LegendFilterBtn
              color={colors.purple}
              label="Intenções"
              active={statusFilter === 'intention'}
              onPress={() => toggleStatusFilter('intention')}
              colors={colors}
            />
          </View>

          {/* Card de Detalhes da Viagem Selecionada no Mapa + WhatsApp */}
          {selectedTrip && (
            <View
              style={[
                styles.selectedCard,
                { backgroundColor: colors.card, borderColor: colors.accent },
              ]}
            >
              <View style={styles.selectedHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.selectedTitle, { color: colors.text }]}>
                    {selectedTrip.title}
                  </Text>
                  <Text style={[styles.selectedMeta, { color: colors.textMuted }]}>
                    {selectedTrip.destination_name}
                    {(selectedTrip.waypoints ?? []).length > 0
                      ? ` → ${selectedTrip.waypoints!.map((w) => w.name).join(' → ')}`
                      : ''}{' '}
                    • Ida: {formatBrDate(selectedTrip.trip_date)}
                    {selectedTrip.return_date
                      ? ` • Volta: ${formatBrDate(selectedTrip.return_date)}`
                      : ''}
                  </Text>
                  {(selectedTrip.waypoints ?? []).length > 0 && (
                    <Text style={[styles.selectedMeta, { color: colors.textMuted }]}>
                      Sequência: 1ª Parada {selectedTrip.destination_name} →{' '}
                      {selectedTrip.waypoints!
                        .map((w, idx) =>
                          idx === selectedTrip.waypoints!.length - 1
                            ? `Destino Final: ${w.name}`
                            : `${idx + 2}ª Parada: ${w.name}`
                        )
                        .join(' → ')}
                    </Text>
                  )}
                  <Text style={[styles.selectedMeta, { color: colors.accent }]}>
                    Rota calculada ({selectedOrigin.name} ida/volta):{' '}
                    {(calculatedTripKm ?? selectedTrip.distance_km).toLocaleString('pt-BR')} km
                  </Text>
                  {selectedTrip.meeting_point || selectedTrip.meeting_time ? (
                    <Text style={[styles.selectedMeta, { color: colors.textMuted }]}>
                      Ponto de encontro: {selectedTrip.meeting_point || 'A definir'}
                      {selectedTrip.meeting_time ? ` às ${selectedTrip.meeting_time}` : ''}
                    </Text>
                  ) : null}
                  <Text style={[styles.selectedSub, { color: colors.textSubtle }]}>
                    Organizado por {formatRiderLabel(selectedAuthor, true)} •{' '}
                    {TRIP_STYLE_LABELS[selectedTrip.trip_style ?? 'bate_e_volta']} •{' '}
                    {selectedTrip.scope === 'group' ? 'Viagem Oficial' : 'Solo'}
                  </Text>
                </View>
                <View style={styles.selectedHeaderRight}>
                  <Pressable onPress={clearSelectedTrip} hitSlop={8}>
                    <X size={20} color={colors.textSubtle} />
                  </Pressable>
                  {selectedFuelEstimate && !selectedFuelEstimate.isElectric && selectedFuelEstimate.primaryCost > 0 && (
                    <View
                      style={[
                        styles.fuelCostBadge,
                        {
                          backgroundColor: 'rgba(14, 165, 233, 0.16)',
                          borderColor: 'rgba(14, 165, 233, 0.45)',
                        },
                      ]}
                    >
                      <View style={styles.fuelBadgeTop}>
                        <Fuel size={12} color={colors.success} />
                        <Text style={[styles.fuelBadgeCaption, { color: colors.success }]}>
                          Est. Combustível
                        </Text>
                      </View>
                      <Text style={[styles.fuelBadgeValue, { color: colors.text }]}>
                        ~{formatCurrencyBr(selectedFuelEstimate.primaryCost)}
                      </Text>
                      <Text style={[styles.fuelBadgeSub, { color: colors.textMuted }]}>
                        {selectedFuelEstimate.primaryLiters.toFixed(1).replace('.', ',')} L • {selectedFuelEstimate.primaryFuelLabel}
                      </Text>
                      {selectedFuelEstimate.isFlex && selectedFuelEstimate.ethanolCost !== null && (
                        <Text style={[styles.fuelBadgeAlt, { color: colors.textSubtle }]}>
                          {selectedFuelEstimate.preferredFuel === 'ethanol'
                            ? `Gasolina: ~${formatCurrencyBr(selectedFuelEstimate.gasolineCost)}`
                            : `Etanol: ~${formatCurrencyBr(selectedFuelEstimate.ethanolCost)}`}
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              </View>

              {selectedTrip.description ? (
                <Text style={[styles.selectedDesc, { color: colors.textMuted }]}>
                  {selectedTrip.description}
                </Text>
              ) : null}

              {selectedTrip.photos && selectedTrip.photos.length > 0 && (
                <View style={styles.selectedPhotosSection}>
                  <Text style={[styles.selectedPhotosTitle, { color: colors.textSubtle }]}>
                    Fotos da Viagem ({selectedTrip.photos.length})
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {selectedTrip.photos.map((photoUrl, idx) => (
                      <Pressable
                        key={`sel-photo-${idx}`}
                        onPress={() => setGalleryIndex(idx)}
                      >
                        <Image
                          source={toImageSource(photoUrl)}
                          style={styles.selectedPhotoThumb}
                        />
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}

              {selectedTrip.status === 'completed' && currentUser && (
                <View style={styles.participationBox}>
                  <ParticipantsPreview
                    participantIds={selectedTrip.participant_ids}
                    label={`${selectedTrip.participant_ids.length} com KM validado`}
                  />

                  {selectedTrip.participant_ids.includes(currentUser.id) ? (
                    <View
                      style={[
                        styles.confirmBtn,
                        {
                          backgroundColor: colors.accentSoft,
                          borderColor: colors.success,
                        },
                      ]}
                    >
                      <UserCheck size={16} color={colors.success} />
                      <Text style={[styles.confirmBtnText, { color: colors.success }]}>
                        KM Validado pela Liderança ✓
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => toggleTripParticipation(selectedTrip.id)}
                      style={[
                        styles.confirmBtn,
                        {
                          backgroundColor: (
                            selectedTrip.pending_participant_ids ?? []
                          ).includes(currentUser.id)
                            ? colors.accentSoft
                            : colors.accent,
                          borderColor: colors.accent,
                        },
                      ]}
                    >
                      <UserCheck
                        size={16}
                        color={
                          (selectedTrip.pending_participant_ids ?? []).includes(
                            currentUser.id
                          )
                            ? colors.accent
                            : '#fff'
                        }
                      />
                      <Text
                        style={[
                          styles.confirmBtnText,
                          {
                            color: (selectedTrip.pending_participant_ids ?? []).includes(
                              currentUser.id
                            )
                              ? colors.accent
                              : '#fff',
                          },
                        ]}
                      >
                        {(selectedTrip.pending_participant_ids ?? []).includes(
                          currentUser.id
                        )
                          ? 'Aguardando Aprovação da Liderança'
                          : 'Eu fui nessa viagem (Solicitar KM)'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}

              {selectedTrip.status !== 'completed' && (
                <View style={styles.participationBox}>
                  <TripPaymentAndPeriodBanner
                    trip={selectedTrip}
                    currentUserId={currentUser?.id}
                  />

                  <ParticipantsPreview
                    participantIds={selectedTrip.participant_ids}
                    label={`${selectedTrip.participant_ids.length} ${
                      selectedTrip.participant_ids.length === 1
                        ? selectedTrip.status === 'intention'
                          ? 'pessoa com intenção'
                          : 'confirmado'
                        : selectedTrip.status === 'intention'
                        ? 'pessoas com intenção'
                        : 'confirmados'
                    }`}
                    hasCost={Boolean(
                      selectedTrip.cost_amount && Number(selectedTrip.cost_amount) > 0
                    )}
                    paidParticipantIds={selectedTrip.paid_participant_ids ?? []}
                    canManagePayments={Boolean(
                      isLeader || selectedTrip.created_by === currentUser?.id
                    )}
                    onTogglePaid={(uid) => toggleParticipantPaid(selectedTrip.id, uid)}
                  />

                  {currentUser && (() => {
                    const userIn = selectedTrip.participant_ids.includes(currentUser.id);
                    const closed =
                      selectedTrip.status === 'planned' &&
                      isConfirmationClosed(selectedTrip);
                    const blockedNew = !userIn && closed;
                    return (
                      <Pressable
                        disabled={blockedNew}
                        onPress={() => toggleTripParticipation(selectedTrip.id)}
                        style={[
                          styles.confirmBtn,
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
                          size={16}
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
                            styles.confirmBtnText,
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
                            ? 'Inscrições encerradas'
                            : userIn
                            ? selectedTrip.status === 'intention'
                              ? 'Intenção Confirmada ✓'
                              : 'Presença Confirmada ✓'
                            : selectedTrip.status === 'intention'
                            ? 'Também tenho intenção'
                            : 'Confirmar presença'}
                        </Text>
                      </Pressable>
                    );
                  })()}
                </View>
              )}

              {typeof selectedTrip.latitude === 'number' &&
                typeof selectedTrip.longitude === 'number' && (
                  <Pressable
                    style={[
                      styles.mapsBtn,
                      { backgroundColor: colors.inputBg, borderColor: colors.accent },
                    ]}
                    onPress={() => {
                      const stops = [
                        {
                          latitude: selectedTrip.latitude as number,
                          longitude: selectedTrip.longitude as number,
                        },
                        ...(selectedTrip.waypoints ?? []).map((w) => ({
                          latitude: w.latitude,
                          longitude: w.longitude,
                        })),
                      ];
                      Linking.openURL(buildGoogleMapsRouteUrl(stops, selectedOrigin));
                    }}
                  >
                    <Navigation size={16} color={colors.accent} />
                    <Text style={[styles.mapsBtnText, { color: colors.accent }]}>
                      Abrir Rota no Google Maps
                    </Text>
                  </Pressable>
                )}

              {selectedAuthor?.phone ? (
                <Pressable
                  style={styles.whatsBtn}
                  onPress={() =>
                    Linking.openURL(
                      buildWhatsAppUrl(selectedAuthor.phone!, selectedTrip.title)
                    )
                  }
                >
                  <WhatsAppIcon size={17} color="#fff" />
                  <Text style={styles.whatsBtnText}>
                    Tirar dúvidas no WhatsApp ({selectedAuthor.nickname})
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}

          {/* Lista de Viagens */}
          <Text style={[styles.sectionTitle, { color: colors.text, marginTop: 18, marginBottom: 10 }]}>
            {statusFilter === 'completed'
              ? 'Viagens Realizadas'
              : statusFilter === 'planned'
              ? 'Viagens Marcadas'
              : statusFilter === 'intention'
              ? 'Intenções de Viagem'
              : 'Próximas Viagens & Intenções'}
          </Text>

          {listTrips.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSubtle }]}>
              Nenhuma viagem encontrada para este filtro.
            </Text>
          ) : (
            listTrips.map((trip) => {
              const author = riders.find((r) => r.id === trip.created_by);
              return (
                <Pressable
                  key={trip.id}
                  onPress={() => handleSelectTrip(trip.id)}
                  style={[
                    styles.tripRow,
                    {
                      backgroundColor: colors.card,
                      borderColor:
                        selectedTripId === trip.id ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.tripTitle, { color: colors.text }]}>
                      {trip.title}
                    </Text>
                    <Text style={[styles.tripMeta, { color: colors.textMuted }]}>
                      {trip.destination_name}
                      {(trip.waypoints ?? []).length > 0
                        ? ` → ${trip.waypoints!.map((w) => w.name).join(' → ')}`
                        : ''}{' '}
                      • {formatBrDate(trip.trip_date)} •{' '}
                      {selectedTripId === trip.id && calculatedTripKm !== null
                        ? calculatedTripKm
                        : trip.distance_km}{' '}
                      km
                    </Text>
                    <Text style={[styles.tripAuthor, { color: colors.textSubtle }]}>
                      Por {formatRiderLabel(author)} •{' '}
                      {trip.scope === 'group' ? 'Viagem Oficial' : 'Solo'} •{' '}
                      {trip.participant_ids.length}{' '}
                      {trip.participant_ids.length === 1 ? 'interessado' : 'interessados'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusBadge,
                      trip.status === 'completed'
                        ? styles.badgeCompleted
                        : trip.status === 'planned'
                        ? styles.badgePlanned
                        : styles.badgeIntention,
                    ]}
                  >
                    <Text style={[styles.statusBadgeText, { color: colors.text }]}>
                      {trip.status === 'completed'
                        ? 'Realizada'
                        : trip.status === 'planned'
                        ? 'Marcada'
                        : 'Intenção'}
                    </Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </Animated.View>
      </ScrollView>

      {/* Modal do Seletor de Visão */}
      <Modal
        visible={filterOpen}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setFilterOpen(false)}
        >
          <View
            style={[
              styles.dropdownCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.dropdownHeader, { color: colors.textSubtle }]}>
              Visualização
            </Text>

            <FilterOption
              label="Viagens Oficiais"
              selected={selectedRiderFilter === 'group'}
              onPress={() => selectOption('group')}
              colors={colors}
            />
            <FilterOption
              label="Grupo Todo"
              selected={selectedRiderFilter === 'all'}
              onPress={() => selectOption('all')}
              colors={colors}
            />

            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <Text style={[styles.dropdownHeader, { color: colors.textSubtle }]}>
              Por Integrante
            </Text>

            <ScrollView style={{ maxHeight: 240 }}>
              {riders
                .filter((r) => r.approval_status !== 'pending' && r.approval_status !== 'blocked')
                .map((rider) => (
                <FilterOption
                  key={rider.id}
                  label={formatRiderLabel(rider)}
                  selected={selectedRiderFilter === rider.id}
                  onPress={() => selectOption(rider.id)}
                  colors={colors}
                />
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Lightbox / Carrossel de Fotos da Viagem */}
      <Modal
        visible={galleryIndex !== null && Boolean(selectedTrip?.photos?.length)}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
      >
        <View style={styles.lightboxOverlay}>
          <Pressable
            onPress={() => setGalleryIndex(null)}
            style={styles.lightboxClose}
          >
            <X size={26} color="#fff" />
          </Pressable>

          {selectedTrip?.photos && galleryIndex !== null && (
            <>
              <Image
                source={toImageSource(selectedTrip.photos[galleryIndex])}
                style={styles.lightboxImg}
                resizeMode="contain"
              />
              <View style={styles.lightboxNav}>
                <Pressable
                  onPress={() =>
                    setGalleryIndex((idx) =>
                      idx === null
                        ? 0
                        : (idx - 1 + selectedTrip.photos!.length) %
                          selectedTrip.photos!.length
                    )
                  }
                  style={styles.lightboxArrow}
                >
                  <ChevronLeft size={24} color="#fff" />
                </Pressable>
                <Text style={styles.lightboxCounter}>
                  {galleryIndex + 1} / {selectedTrip.photos.length}
                </Text>
                <Pressable
                  onPress={() =>
                    setGalleryIndex((idx) =>
                      idx === null ? 0 : (idx + 1) % selectedTrip.photos!.length
                    )
                  }
                  style={styles.lightboxArrow}
                >
                  <ChevronRight size={24} color="#fff" />
                </Pressable>
              </View>
            </>
          )}
        </View>
      </Modal>
    </View>
  );
}

function FilterOption({
  label,
  selected,
  onPress,
  colors,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  colors: ReturnType<typeof useApp>['colors'];
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.optionRow,
        selected && { backgroundColor: colors.accentSoft },
      ]}
    >
      <Text
        style={[
          styles.optionText,
          { color: selected ? colors.accent : colors.text },
        ]}
      >
        {label}
      </Text>
      {selected && <Check size={16} color={colors.accent} />}
    </Pressable>
  );
}

function LegendFilterBtn({
  color,
  label,
  active,
  onPress,
  colors,
}: {
  color: string;
  label: string;
  active: boolean;
  onPress: () => void;
  colors: ReturnType<typeof useApp>['colors'];
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.legendBtn,
        {
          backgroundColor: active ? colors.accentSoft : colors.card,
          borderColor: active ? color : colors.border,
        },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text
        style={[
          styles.legendText,
          { color: active ? colors.text : colors.textMuted },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  demoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  demoBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  topFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  topFilterLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topFilterText: {
    fontSize: 14,
    fontWeight: '700',
  },
  kpiGrid: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  kpiCard: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    gap: 6,
  },
  kpiValue: { fontSize: 17, fontWeight: '800' },
  kpiLabel: { fontSize: 11 },
  legendFilterRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  legendBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 12, fontWeight: '700' },
  selectedCard: {
    marginTop: 14,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
  },
  selectedHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  selectedHeaderRight: {
    alignItems: 'flex-end',
    gap: 8,
    flexShrink: 0,
  },
  fuelCostBadge: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 7,
    alignItems: 'flex-end',
    minWidth: 112,
  },
  fuelBadgeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  fuelBadgeCaption: {
    fontSize: 10,
    fontWeight: '800',
  },
  fuelBadgeValue: {
    fontSize: 14,
    fontWeight: '900',
    marginTop: 2,
  },
  fuelBadgeSub: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },
  fuelBadgeAlt: {
    fontSize: 9,
    fontWeight: '600',
    marginTop: 2,
  },
  selectedTitle: { fontSize: 16, fontWeight: '800' },
  selectedMeta: { fontSize: 12, marginTop: 3, fontWeight: '600' },
  selectedSub: { fontSize: 11, marginTop: 4 },
  selectedDesc: { fontSize: 13, marginTop: 10 },
  selectedPhotosSection: { marginTop: 12 },
  selectedPhotosTitle: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
  selectedPhotoThumb: { width: 92, height: 68, borderRadius: 10 },
  participationBox: { marginTop: 12, gap: 8 },
  participantsInfo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  participantsText: { fontSize: 12, fontWeight: '700' },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
  },
  confirmBtnText: { fontWeight: '700', fontSize: 13 },
  mapsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    paddingVertical: 11,
    marginTop: 12,
  },
  mapsBtnText: { fontWeight: '700', fontSize: 13 },
  whatsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#0284C7',
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: 12,
  },
  whatsBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  emptyText: { fontSize: 13 },
  tripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    gap: 10,
  },
  tripTitle: { fontWeight: '700', fontSize: 15 },
  tripMeta: { fontSize: 12, marginTop: 3 },
  tripAuthor: { fontSize: 11, marginTop: 3 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  badgeCompleted: { backgroundColor: 'rgba(14, 165, 233, 0.22)' },
  badgePlanned: { backgroundColor: 'rgba(245, 158, 11, 0.22)' },
  badgeIntention: { backgroundColor: 'rgba(168, 85, 247, 0.22)' },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 24,
  },
  dropdownCard: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
  },
  dropdownHeader: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 6,
    marginTop: 4,
  },
  divider: {
    height: 1,
    marginVertical: 10,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  optionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  lightboxOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  lightboxClose: {
    position: 'absolute',
    top: 44,
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  lightboxImg: {
    width: '100%',
    height: '70%',
  },
  lightboxNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
    marginTop: 16,
  },
  lightboxArrow: {
    padding: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  lightboxCounter: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
});
