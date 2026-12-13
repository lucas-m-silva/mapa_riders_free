import React, { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CheckCircle2, Clock, User, X } from 'lucide-react-native';
import { useApp } from '../contexts/AppContext';
import { RiderProfile, toImageSource } from '../types/models';
import { RiderProfileModal } from './RiderProfileModal';

interface ParticipantsPreviewProps {
  participantIds: string[];
  label: string;
  hasCost?: boolean;
  paidParticipantIds?: string[];
  canManagePayments?: boolean;
  onTogglePaid?: (userId: string) => void;
}

export function ParticipantsPreview({
  participantIds,
  label,
  hasCost = false,
  paidParticipantIds = [],
  canManagePayments = false,
  onTogglePaid,
}: ParticipantsPreviewProps) {
  const { colors, riders } = useApp();
  const [listOpen, setListOpen] = useState(false);
  const [selectedRider, setSelectedRider] = useState<RiderProfile | null>(null);

  const participants = participantIds
    .map((id) => riders.find((r) => r.id === id))
    .filter((r): r is RiderProfile => Boolean(r));

  const visibleStack = participants.slice(0, 4);
  const extraCount = Math.max(0, participants.length - visibleStack.length);

  return (
    <>
      <Pressable onPress={() => setListOpen(true)} style={styles.triggerRow}>
        <View style={styles.avatarStack}>
          {visibleStack.map((person, idx) => (
            <View
              key={person.id}
              style={[
                styles.stackItem,
                {
                  marginLeft: idx === 0 ? 0 : -10,
                  borderColor: colors.card,
                  backgroundColor: colors.inputBg,
                },
              ]}
            >
              {person.avatar_url ? (
                <Image
                  source={toImageSource(person.avatar_url)}
                  style={styles.stackImg}
                />
              ) : (
                <User size={14} color={colors.textSubtle} />
              )}
            </View>
          ))}
          {extraCount > 0 && (
            <View
              style={[
                styles.stackItem,
                {
                  marginLeft: -10,
                  borderColor: colors.card,
                  backgroundColor: colors.accentSoft,
                },
              ]}
            >
              <Text style={[styles.extraText, { color: colors.accent }]}>
                +{extraCount}
              </Text>
            </View>
          )}
        </View>

        <Text style={[styles.labelText, { color: colors.textMuted }]}>
          {label}
        </Text>
      </Pressable>

      {/* Modal com a foto e o nome de todos os confirmados */}
      <Modal
        visible={listOpen}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setListOpen(false)}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>
                  {label}
                </Text>
                {hasCost && canManagePayments && (
                  <Text style={{ fontSize: 11, color: colors.accent, fontWeight: '600', marginTop: 2 }}>
                    Toque no botão de pagamento para marcar quem já pagou
                  </Text>
                )}
              </View>
              <Pressable onPress={() => setListOpen(false)}>
                <X size={20} color={colors.textSubtle} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 360 }}>
              <View style={styles.grid}>
                {participants.map((person) => {
                  const isPaid = paidParticipantIds.includes(person.id);
                  return (
                    <View
                      key={person.id}
                      style={[
                        styles.personCard,
                        {
                          backgroundColor: colors.inputBg,
                          borderColor:
                            hasCost && isPaid ? colors.success : colors.border,
                        },
                      ]}
                    >
                      <Pressable
                        onPress={() => {
                          setListOpen(false);
                          setSelectedRider(person);
                        }}
                        style={{ alignItems: 'center', width: '100%' }}
                      >
                        <View
                          style={[
                            styles.gridAvatarBox,
                            { backgroundColor: colors.card, borderColor: colors.accent },
                          ]}
                        >
                          {person.avatar_url ? (
                            <Image
                              source={toImageSource(person.avatar_url)}
                              style={styles.gridAvatar}
                            />
                          ) : (
                            <User size={24} color={colors.textSubtle} />
                          )}
                        </View>
                        <Text
                          numberOfLines={1}
                          style={[styles.personName, { color: colors.text }]}
                        >
                          {person.full_name}
                        </Text>
                        {person.bike_model ? (
                          <Text
                            numberOfLines={1}
                            style={[styles.personBike, { color: colors.textSubtle }]}
                          >
                            {person.bike_model}
                          </Text>
                        ) : null}
                      </Pressable>

                      {hasCost && (
                        <Pressable
                          disabled={!canManagePayments}
                          onPress={() => onTogglePaid?.(person.id)}
                          style={[
                            styles.payStatusBtn,
                            {
                              backgroundColor: isPaid
                                ? 'rgba(14, 165, 233, 0.16)'
                                : 'rgba(245, 158, 11, 0.14)',
                              borderColor: isPaid ? colors.success : colors.warning,
                            },
                          ]}
                        >
                          {isPaid ? (
                            <CheckCircle2 size={12} color={colors.success} />
                          ) : (
                            <Clock size={12} color={colors.warning} />
                          )}
                          <Text
                            style={[
                              styles.payStatusText,
                              { color: isPaid ? colors.success : colors.warning },
                            ]}
                          >
                            {isPaid
                              ? 'Pago ✓'
                              : canManagePayments
                              ? 'Marcar Pago'
                              : 'Pendente'}
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Perfil completo do integrante ao clicar na foto */}
      <RiderProfileModal
        rider={selectedRider}
        visible={selectedRider !== null}
        onClose={() => setSelectedRider(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  triggerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  avatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stackItem: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  stackImg: { width: '100%', height: '100%' },
  extraText: { fontSize: 10, fontWeight: '800' },
  labelText: { fontSize: 12, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  personCard: {
    width: '48%',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  gridAvatarBox: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 8,
  },
  gridAvatar: { width: '100%', height: '100%' },
  personName: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  personBike: { fontSize: 11, marginTop: 2, textAlign: 'center' },
  payStatusBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    width: '100%',
  },
  payStatusText: {
    fontSize: 11,
    fontWeight: '800',
  },
});
