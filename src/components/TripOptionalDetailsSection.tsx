import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDollarSign,
  AlertTriangle,
  X,
} from 'lucide-react-native';
import { useApp } from '../contexts/AppContext';
import {
  formatCurrencyBr,
  isConfirmationClosed,
  Trip,
} from '../types/models';
import { DatePickerField, formatBrDate } from './DateTimePickerField';

export function parseCostAmount(raw: string): number {
  const cleaned = raw.replace(/[^0-9.,]/g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0;
}

interface TripOptionalDetailsSectionProps {
  confirmationStartDate: string;
  onChangeConfirmationStart: (val: string) => void;
  confirmationEndDate: string;
  onChangeConfirmationEnd: (val: string) => void;
  costAmountText: string;
  onChangeCostAmountText: (val: string) => void;
  costDescription: string;
  onChangeCostDescription: (val: string) => void;
  paymentDeadline: string;
  onChangePaymentDeadline: (val: string) => void;
  defaultExpanded?: boolean;
}

export function TripOptionalDetailsSection({
  confirmationStartDate,
  onChangeConfirmationStart,
  confirmationEndDate,
  onChangeConfirmationEnd,
  costAmountText,
  onChangeCostAmountText,
  costDescription,
  onChangeCostDescription,
  paymentDeadline,
  onChangePaymentDeadline,
  defaultExpanded = false,
}: TripOptionalDetailsSectionProps) {
  const { colors } = useApp();
  const [expanded, setExpanded] = useState(defaultExpanded);

  const numericCost = parseCostAmount(costAmountText);
  const hasAnyFilled =
    Boolean(confirmationStartDate) ||
    Boolean(confirmationEndDate) ||
    numericCost > 0 ||
    Boolean(paymentDeadline);

  return (
    <View
      style={[
        styles.accordionBox,
        { backgroundColor: colors.inputBg, borderColor: colors.border },
      ]}
    >
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        style={styles.accordionHeader}
      >
        <View style={styles.accordionTitleWrap}>
          <CircleDollarSign size={16} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.accordionTitle, { color: colors.text }]}>
              Prazo de Confirmação e Valor (Opcional)
            </Text>
            <Text style={[styles.accordionSub, { color: colors.textSubtle }]}>
              {hasAnyFilled
                ? 'Configurado — toque para editar'
                : 'Toque para definir prazo de inscrição ou valor da viagem'}
            </Text>
          </View>
        </View>
        {expanded ? (
          <ChevronUp size={18} color={colors.textSubtle} />
        ) : (
          <ChevronDown size={18} color={colors.textSubtle} />
        )}
      </Pressable>

      {expanded && (
        <View style={[styles.accordionBody, { borderTopColor: colors.border }]}>
          <Text style={[styles.subLabel, { color: colors.textMuted }]}>
            Período para confirmar presença (opcional)
          </Text>

          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <DatePickerField
                label="Início das inscrições"
                value={confirmationStartDate}
                onChange={onChangeConfirmationStart}
              />
              {Boolean(confirmationStartDate) && (
                <Pressable
                  onPress={() => onChangeConfirmationStart('')}
                  style={styles.clearLink}
                >
                  <X size={12} color={colors.textSubtle} />
                  <Text style={[styles.clearText, { color: colors.textSubtle }]}>
                    Limpar início
                  </Text>
                </Pressable>
              )}
            </View>

            <View style={{ flex: 1 }}>
              <DatePickerField
                label="Prazo final"
                value={confirmationEndDate}
                onChange={onChangeConfirmationEnd}
              />
              {Boolean(confirmationEndDate) && (
                <Pressable
                  onPress={() => onChangeConfirmationEnd('')}
                  style={styles.clearLink}
                >
                  <X size={12} color={colors.textSubtle} />
                  <Text style={[styles.clearText, { color: colors.textSubtle }]}>
                    Limpar prazo
                  </Text>
                </Pressable>
              )}
            </View>
          </View>

          <Text style={[styles.subLabel, { color: colors.textMuted, marginTop: 6 }]}>
            Valor da viagem em R$ (opcional)
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            placeholder="Ex: 120,00 (deixe vazio se for gratuita)"
            placeholderTextColor={colors.textSubtle}
            keyboardType="decimal-pad"
            value={costAmountText}
            onChangeText={onChangeCostAmountText}
          />

          {numericCost > 0 && (
            <>
              <Text style={[styles.subLabel, { color: colors.accent }]}>
                Motivo da cobrança * (obrigatório)
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.card,
                    borderColor: costDescription.trim() ? colors.border : colors.warning,
                    color: colors.text,
                  },
                ]}
                placeholder="Ex: Pousada, camping, churrasco ou carro de apoio"
                placeholderTextColor={colors.textSubtle}
                maxLength={200}
                value={costDescription}
                onChangeText={onChangeCostDescription}
              />

              <DatePickerField
                label="Data final para pagamento (opcional)"
                value={paymentDeadline}
                onChange={onChangePaymentDeadline}
              />
              {Boolean(paymentDeadline) && (
                <Pressable
                  onPress={() => onChangePaymentDeadline('')}
                  style={styles.clearLink}
                >
                  <X size={12} color={colors.textSubtle} />
                  <Text style={[styles.clearText, { color: colors.textSubtle }]}>
                    Limpar data final de pagamento
                  </Text>
                </Pressable>
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}

interface TripPaymentAndPeriodBannerProps {
  trip: Trip;
  currentUserId?: string;
}

export function TripPaymentAndPeriodBanner({
  trip,
  currentUserId,
}: TripPaymentAndPeriodBannerProps) {
  const { colors } = useApp();
  const hasPeriod = Boolean(trip.confirmation_start_date || trip.confirmation_end_date);
  const cost = Number(trip.cost_amount ?? 0);
  const hasCost = Number.isFinite(cost) && cost > 0;

  if (!hasPeriod && !hasCost) return null;

  const closed = isConfirmationClosed(trip);
  const isConfirmed = Boolean(currentUserId && trip.participant_ids.includes(currentUserId));
  const isPaid = Boolean(
    currentUserId && (trip.paid_participant_ids ?? []).includes(currentUserId)
  );
  const paidCount = (trip.paid_participant_ids ?? []).filter((id) =>
    trip.participant_ids.includes(id)
  ).length;

  return (
    <View
      style={[
        styles.infoBox,
        { backgroundColor: colors.inputBg, borderColor: colors.border },
      ]}
    >
      {hasPeriod && (
        <View style={styles.infoRow}>
          <CalendarClock
            size={13}
            color={closed ? colors.danger : colors.accent}
          />
          <Text
            style={[
              styles.infoText,
              { color: closed ? colors.danger : colors.textMuted },
            ]}
          >
            {closed ? 'Inscrições encerradas' : 'Confirmação'}:{' '}
            {trip.confirmation_start_date
              ? formatBrDate(trip.confirmation_start_date)
              : 'Aberta'}{' '}
            até{' '}
            {trip.confirmation_end_date
              ? formatBrDate(trip.confirmation_end_date)
              : 'o dia da viagem'}
          </Text>
        </View>
      )}

      {hasCost && (
        <>
          <View style={styles.infoRow}>
            <CircleDollarSign size={13} color={colors.accent} />
            <Text style={[styles.infoText, { color: colors.text }]}>
              <Text style={{ fontWeight: '800', color: colors.accent }}>
                {formatCurrencyBr(cost)}
              </Text>
              {trip.cost_description ? ` — ${trip.cost_description}` : ''}
              {trip.payment_deadline
                ? ` • Pagar até ${formatBrDate(trip.payment_deadline)}`
                : ''}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <CheckCircle2 size={13} color={colors.success} />
            <Text style={[styles.infoText, { color: colors.textSubtle }]}>
              Pagamentos confirmados: {paidCount} de {trip.participant_ids.length}
            </Text>
          </View>

          {isConfirmed && trip.status === 'planned' && (
            <View
              style={[
                styles.myPayBadge,
                {
                  backgroundColor: isPaid
                    ? 'rgba(14, 165, 233, 0.14)'
                    : 'rgba(245, 158, 11, 0.14)',
                  borderColor: isPaid ? colors.success : colors.warning,
                },
              ]}
            >
              {isPaid ? (
                <CheckCircle2 size={13} color={colors.success} />
              ) : (
                <AlertTriangle size={13} color={colors.warning} />
              )}
              <Text
                style={[
                  styles.myPayText,
                  { color: isPaid ? colors.success : colors.warning },
                ]}
              >
                {isPaid
                  ? 'Seu pagamento está confirmado ✓'
                  : 'Pagamento pendente. Se você já pagou, isso pode ser um erro — confirme com o líder.'}
              </Text>
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  accordionBox: {
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
    overflow: 'hidden',
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 8,
  },
  accordionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  accordionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  accordionSub: {
    fontSize: 11,
    marginTop: 1,
  },
  accordionBody: {
    borderTopWidth: 1,
    padding: 12,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 8,
  },
  clearLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: -6,
    marginBottom: 8,
  },
  clearText: {
    fontSize: 11,
    fontWeight: '600',
  },
  input: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
    borderWidth: 1,
    fontSize: 14,
  },
  infoBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    marginTop: 8,
    gap: 5,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  infoText: {
    fontSize: 12,
    flex: 1,
    lineHeight: 17,
  },
  myPayBadge: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    marginTop: 4,
  },
  myPayText: {
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
    lineHeight: 15,
  },
});
