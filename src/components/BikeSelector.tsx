import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Bike, Calendar, ChevronDown, X } from 'lucide-react-native';
import { useApp } from '../contexts/AppContext';
import {
  MOTORCYCLE_BRANDS,
  MOTORCYCLES_BR,
} from '../data/motorcyclesBr';

const BIKE_YEAR_OPTIONS: number[] = Array.from(
  { length: new Date().getFullYear() + 1 - 1985 + 1 },
  (_, idx) => new Date().getFullYear() + 1 - idx
);

interface BikeSelectorProps {
  brand: string;
  model: string;
  cc: number | null;
  year?: number | null;
  onChange: (next: {
    brand: string;
    model: string;
    cc: number | null;
    year?: number | null;
  }) => void;
}

export function BikeSelector({ brand, model, cc, year = null, onChange }: BikeSelectorProps) {
  const { colors } = useApp();
  const [pickerType, setPickerType] = useState<'brand' | 'model' | 'year' | null>(null);
  const [customModel, setCustomModel] = useState('');

  const modelsForBrand = brand ? MOTORCYCLES_BR[brand] ?? [] : [];

  const selectBrand = (selectedBrand: string) => {
    const firstModel = MOTORCYCLES_BR[selectedBrand]?.[0];
    onChange({
      brand: selectedBrand,
      model: firstModel?.model ?? '',
      cc: firstModel?.cc ?? null,
      year,
    });
    setPickerType(null);
  };

  const selectModel = (selectedModel: string, autoCc: number) => {
    onChange({
      brand,
      model: selectedModel,
      cc: autoCc,
      year,
    });
    setPickerType(null);
  };

  const selectYear = (selectedYear: number) => {
    onChange({
      brand,
      model,
      cc,
      year: selectedYear,
    });
    setPickerType(null);
  };

  return (
    <View style={styles.container}>
      {/* Marca */}
      <Pressable
        style={[
          styles.selectRow,
          { backgroundColor: colors.inputBg, borderColor: colors.border },
        ]}
        onPress={() => setPickerType('brand')}
      >
        <Bike size={17} color={colors.textSubtle} />
        <Text
          style={[
            styles.selectText,
            { color: brand ? colors.text : colors.textSubtle },
          ]}
        >
          {brand || 'Selecionar Marca da Moto'}
        </Text>
        <ChevronDown size={17} color={colors.textSubtle} />
      </Pressable>

      {/* Modelo */}
      <Pressable
        style={[
          styles.selectRow,
          { backgroundColor: colors.inputBg, borderColor: colors.border },
          !brand && { opacity: 0.6 },
        ]}
        onPress={() => brand && setPickerType('model')}
      >
        <Bike size={17} color={colors.textSubtle} />
        <Text
          style={[
            styles.selectText,
            { color: model ? colors.text : colors.textSubtle },
          ]}
        >
          {model || (brand ? 'Selecionar Modelo' : 'Escolha a marca primeiro')}
        </Text>
        <ChevronDown size={17} color={colors.textSubtle} />
      </Pressable>

      {/* Ano da Moto */}
      <Pressable
        style={[
          styles.selectRow,
          { backgroundColor: colors.inputBg, borderColor: colors.border },
        ]}
        onPress={() => setPickerType('year')}
      >
        <Calendar size={17} color={colors.textSubtle} />
        <Text
          style={[
            styles.selectText,
            { color: year ? colors.text : colors.textSubtle },
          ]}
        >
          {year ? `Ano ${year}` : 'Selecionar Ano da Moto'}
        </Text>
        <ChevronDown size={17} color={colors.textSubtle} />
      </Pressable>

      {/* Modelo customizado caso selecione Outra */}
      {brand === 'Outra' && (
        <TextInput
          style={[
            styles.customInput,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.border,
              color: colors.text,
            },
          ]}
          placeholder="Digite o nome da sua moto"
          placeholderTextColor={colors.textSubtle}
          value={customModel || (model !== 'Outro Modelo' ? model : '')}
          onChangeText={(txt) => {
            setCustomModel(txt);
            onChange({ brand, model: txt || 'Outro Modelo', cc, year });
          }}
        />
      )}

      {/* Modal de Seleção */}
      <Modal
        visible={pickerType !== null}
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
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {pickerType === 'brand'
                  ? 'Escolha a Marca'
                  : pickerType === 'year'
                  ? 'Escolha o Ano da Moto'
                  : `Modelos ${brand}`}
              </Text>
              <Pressable onPress={() => setPickerType(null)}>
                <X size={22} color={colors.textSubtle} />
              </Pressable>
            </View>

            <ScrollView style={styles.listScroll}>
              {pickerType === 'brand' &&
                MOTORCYCLE_BRANDS.map((b) => (
                  <Pressable
                    key={b}
                    style={[
                      styles.optionItem,
                      { borderBottomColor: colors.border },
                      brand === b && { backgroundColor: colors.accentSoft },
                    ]}
                    onPress={() => selectBrand(b)}
                  >
                    <Text style={[styles.optionText, { color: colors.text }]}>
                      {b}
                    </Text>
                  </Pressable>
                ))}

              {pickerType === 'model' &&
                modelsForBrand.map((m) => (
                  <Pressable
                    key={m.model}
                    style={[
                      styles.optionItem,
                      { borderBottomColor: colors.border },
                      model === m.model && { backgroundColor: colors.accentSoft },
                    ]}
                    onPress={() => selectModel(m.model, m.cc)}
                  >
                    <Text style={[styles.optionText, { color: colors.text }]}>
                      {m.model}
                    </Text>
                  </Pressable>
                ))}

              {pickerType === 'year' &&
                BIKE_YEAR_OPTIONS.map((y) => (
                  <Pressable
                    key={y}
                    style={[
                      styles.optionItem,
                      { borderBottomColor: colors.border },
                      year === y && { backgroundColor: colors.accentSoft },
                    ]}
                    onPress={() => selectYear(y)}
                  >
                    <Text style={[styles.optionText, { color: colors.text }]}>
                      {y}
                    </Text>
                  </Pressable>
                ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: 10,
    marginBottom: 12,
  },
  selectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
  },
  selectText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  customInput: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    maxHeight: '75%',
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
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  listScroll: {
    maxHeight: 360,
  },
  optionItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderRadius: 8,
  },
  optionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  optionCc: {
    fontSize: 13,
    fontWeight: '800',
  },
});
