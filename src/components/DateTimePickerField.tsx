import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react-native';
import { useApp } from '../contexts/AppContext';

const MONTHS_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const WEEKDAYS_PT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

const TIME_SLOTS: string[] = [];
for (let h = 4; h <= 23; h++) {
  const hh = String(h).padStart(2, '0');
  TIME_SLOTS.push(`${hh}:00`, `${hh}:30`);
}

export function formatBrDate(isoDate?: string | null): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

interface DatePickerFieldProps {
  label: string;
  value: string; // YYYY-MM-DD
  onChange: (isoDate: string) => void;
}

export function DatePickerField({ label, value, onChange }: DatePickerFieldProps) {
  const { colors } = useApp();
  const [open, setOpen] = useState(false);

  const initialDate = useMemo(() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m, d] = value.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date();
  }, [value]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();

  const cells: (number | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectDay = (day: number) => {
    const mm = String(viewMonth + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    onChange(`${viewYear}-${mm}-${dd}`);
    setOpen(false);
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[
          styles.fieldBtn,
          { backgroundColor: colors.inputBg, borderColor: colors.border },
        ]}
      >
        <Calendar size={16} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.fieldLabel, { color: colors.textSubtle }]}>{label}</Text>
          <Text style={[styles.fieldValue, { color: value ? colors.text : colors.textSubtle }]}>
            {value ? formatBrDate(value) : 'Selecionar data'}
          </Text>
        </View>
      </Pressable>

      <Modal
        visible={open}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>{label}</Text>
              <Pressable onPress={() => setOpen(false)}>
                <X size={22} color={colors.textSubtle} />
              </Pressable>
            </View>

            <View style={styles.monthBar}>
              <Pressable onPress={prevMonth} style={styles.navBtn}>
                <ChevronLeft size={20} color={colors.text} />
              </Pressable>
              <Text style={[styles.monthTitle, { color: colors.text }]}>
                {MONTHS_PT[viewMonth]} {viewYear}
              </Text>
              <Pressable onPress={nextMonth} style={styles.navBtn}>
                <ChevronRight size={20} color={colors.text} />
              </Pressable>
            </View>

            <View style={styles.weekRow}>
              {WEEKDAYS_PT.map((w, idx) => (
                <Text key={idx} style={[styles.weekText, { color: colors.textSubtle }]}>
                  {w}
                </Text>
              ))}
            </View>

            <View style={styles.daysGrid}>
              {cells.map((day, idx) => {
                if (!day) return <View key={idx} style={styles.dayCell} />;
                const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const selected = iso === value;
                return (
                  <Pressable
                    key={idx}
                    onPress={() => selectDay(day)}
                    style={[
                      styles.dayCell,
                      selected && { backgroundColor: colors.accent, borderRadius: 10 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        { color: selected ? '#fff' : colors.text },
                      ]}
                    >
                      {day}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

interface TimePickerFieldProps {
  label: string;
  value: string;
  onChange: (time: string) => void;
}

export function TimePickerField({ label, value, onChange }: TimePickerFieldProps) {
  const { colors } = useApp();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[
          styles.fieldBtn,
          { backgroundColor: colors.inputBg, borderColor: colors.border },
        ]}
      >
        <Clock size={16} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.fieldLabel, { color: colors.textSubtle }]}>{label}</Text>
          <Text style={[styles.fieldValue, { color: value ? colors.text : colors.textSubtle }]}>
            {value || 'Selecionar horário'}
          </Text>
        </View>
      </Pressable>

      <Modal
        visible={open}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>{label}</Text>
              <Pressable onPress={() => setOpen(false)}>
                <X size={22} color={colors.textSubtle} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 300 }}>
              <View style={styles.timeGrid}>
                {TIME_SLOTS.map((slot) => {
                  const selected = slot === value;
                  return (
                    <Pressable
                      key={slot}
                      onPress={() => {
                        onChange(slot);
                        setOpen(false);
                      }}
                      style={[
                        styles.timeChip,
                        {
                          backgroundColor: selected ? colors.accent : colors.inputBg,
                          borderColor: selected ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.timeText,
                          { color: selected ? '#fff' : colors.text },
                        ]}
                      >
                        {slot}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fieldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  fieldLabel: { fontSize: 11, fontWeight: '600' },
  fieldValue: { fontSize: 14, fontWeight: '700', marginTop: 1 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  navBtn: { padding: 6 },
  monthTitle: { fontSize: 15, fontWeight: '700' },
  weekRow: { flexDirection: 'row', marginBottom: 6 },
  weekText: {
    width: '14.28%',
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
  },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: '14.28%',
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: { fontSize: 14, fontWeight: '600' },
  timeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  timeChip: {
    width: '23%',
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  timeText: { fontSize: 13, fontWeight: '700' },
});
