import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MapPin, Search, X } from 'lucide-react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { useApp } from '../contexts/AppContext';
import { calculateRouteFromTeresina, TERESINA_COORDS } from '../utils/routing';

interface NominatimItem {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

interface LocationPickerFieldProps {
  destination: string;
  latitude?: number;
  longitude?: number;
  onChange: (next: {
    destination: string;
    latitude: number;
    longitude: number;
    calculatedRoundTripKm: number;
  }) => void;
}

export function LocationPickerField({
  destination,
  latitude,
  longitude,
  onChange,
}: LocationPickerFieldProps) {
  const { colors } = useApp();
  const [query, setQuery] = useState(destination);
  const [suggestions, setSuggestions] = useState<NominatimItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const skipNextSearchRef = useRef(false);

  useEffect(() => {
    if (destination !== query) {
      skipNextSearchRef.current = true;
      setQuery(destination);
    }
  }, [destination]);

  useEffect(() => {
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }

    const clean = query.trim();
    if (clean.length < 3) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=br&limit=5&q=${encodeURIComponent(
          clean
        )}`;
        const res = await fetch(url, {
          headers: { 'Accept-Language': 'pt-BR' },
        });
        if (res.ok) {
          const data = (await res.json()) as NominatimItem[];
          setSuggestions(data);
        }
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [query]);

  const applyCoordinates = async (name: string, lat: number, lng: number) => {
    const route = await calculateRouteFromTeresina(lat, lng);
    onChange({
      destination: name,
      latitude: lat,
      longitude: lng,
      calculatedRoundTripKm: route.roundTripKm,
    });
  };

  const handleSelectSuggestion = async (item: NominatimItem) => {
    const shortName = item.display_name.split(',').slice(0, 2).join(', ');
    skipNextSearchRef.current = true;
    setQuery(shortName);
    setSuggestions([]);
    await applyCoordinates(shortName, Number(item.lat), Number(item.lon));
  };

  useEffect(() => {
    if (Platform.OS !== 'web' || !mapModalOpen) return;
    const handler = async (event: MessageEvent) => {
      try {
        const data =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.type === 'pickLocation') {
          const label = query.trim() || `${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}`;
          skipNextSearchRef.current = true;
          setSuggestions([]);
          setMapModalOpen(false);
          await applyCoordinates(label, data.lat, data.lng);
        }
      } catch {
        // ignora
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [mapModalOpen, query]);

  const pickerHtml = useMemo(() => {
    const initLat = latitude ?? TERESINA_COORDS.latitude;
    const initLng = longitude ?? TERESINA_COORDS.longitude;
    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; }</style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    const map = L.map('map').setView([${initLat}, ${initLng}], 7);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
    let marker = L.marker([${initLat}, ${initLng}]).addTo(map);
    map.on('click', (e) => {
      const { lat, lng } = e.latlng;
      marker.setLatLng([lat, lng]);
      const msg = JSON.stringify({ type: 'pickLocation', lat, lng });
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(msg);
      else if (window.parent) window.parent.postMessage(msg, '*');
    });
  </script>
</body>
</html>`;
  }, [latitude, longitude]);

  const handleWebViewPick = async (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data?.type === 'pickLocation') {
        const label = query.trim() || `${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}`;
        skipNextSearchRef.current = true;
        setSuggestions([]);
        setMapModalOpen(false);
        await applyCoordinates(label, data.lat, data.lng);
      }
    } catch {
      // ignora
    }
  };

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.inputRow,
          { backgroundColor: colors.inputBg, borderColor: colors.border },
        ]}
      >
        <Search size={16} color={colors.textSubtle} />
        <TextInput
          style={[styles.input, { color: colors.text }]}
          placeholder="Destino / endereço (digite para buscar)"
          placeholderTextColor={colors.textSubtle}
          value={query}
          onChangeText={(txt) => {
            setQuery(txt);
            onChange({
              destination: txt,
              latitude: latitude ?? TERESINA_COORDS.latitude,
              longitude: longitude ?? TERESINA_COORDS.longitude,
              calculatedRoundTripKm: 0,
            });
          }}
        />
        {searching && <ActivityIndicator size="small" color={colors.accent} />}
        <Pressable
          onPress={() => setMapModalOpen(true)}
          style={[styles.mapPickBtn, { backgroundColor: colors.accentSoft }]}
        >
          <MapPin size={15} color={colors.accent} />
          <Text style={[styles.mapPickText, { color: colors.accent }]}>Mapa</Text>
        </Pressable>
      </View>

      {suggestions.length > 0 && (
        <View
          style={[
            styles.suggestionsBox,
            { backgroundColor: colors.inputBg, borderColor: colors.border },
          ]}
        >
          <ScrollView style={{ maxHeight: 140 }}>
            {suggestions.map((item) => (
              <Pressable
                key={item.place_id}
                onPress={() => handleSelectSuggestion(item)}
                style={[styles.suggestionItem, { borderBottomColor: colors.border }]}
              >
                <Text
                  numberOfLines={2}
                  style={[styles.suggestionText, { color: colors.text }]}
                >
                  {item.display_name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      <Modal visible={mapModalOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Toque no mapa para selecionar o destino
              </Text>
              <Pressable onPress={() => setMapModalOpen(false)}>
                <X size={22} color={colors.textSubtle} />
              </Pressable>
            </View>
            <View style={styles.mapFrame}>
              {Platform.OS === 'web' ? (
                <iframe
                  title="Selecionar Local"
                  srcDoc={pickerHtml}
                  style={{ width: '100%', height: '100%', border: 'none' }}
                />
              ) : (
                <WebView
                  originWhitelist={['*']}
                  source={{ html: pickerHtml }}
                  onMessage={handleWebViewPick}
                  javaScriptEnabled
                />
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: 10 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  input: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 14,
  },
  mapPickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
  },
  mapPickText: { fontSize: 12, fontWeight: '700' },
  suggestionsBox: {
    marginTop: 4,
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
  },
  suggestionItem: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  suggestionText: { fontSize: 12 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    height: '75%',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  modalTitle: { fontSize: 14, fontWeight: '700', flex: 1 },
  mapFrame: { flex: 1, borderRadius: 12, overflow: 'hidden' },
});
