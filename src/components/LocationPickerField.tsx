import * as Location from 'expo-location';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, MapPin, Pencil, Search, X } from 'lucide-react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { useApp } from '../contexts/AppContext';
import { calculateRouteFromTeresina, TERESINA_COORDS } from '../utils/routing';

interface NominatimItem {
  place_id: number | string;
  display_name: string;
  lat: string;
  lon: string;
}

async function searchPlacesBrazil(clean: string): Promise<NominatimItem[]> {
  const dedupe = (list: NominatimItem[]) => {
    const seen = new Set<string>();
    return list.filter((item) => {
      const key = item.display_name.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  // 1) Tenta Nominatim com User-Agent válido (obrigatório no Android/iOS)
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=br&limit=5&q=${encodeURIComponent(
      clean
    )}`;
    const res = await fetch(url, {
      headers: {
        'Accept-Language': 'pt-BR',
        'User-Agent': 'RidersFreeApp/1.0 (https://riders-free.pages.dev)',
      },
    });
    if (res.ok) {
      const data = (await res.json()) as NominatimItem[];
      if (Array.isArray(data) && data.length > 0) {
        return dedupe(data);
      }
    }
  } catch {
    // fallback abaixo
  }

  // 2) Fallback: Photon (OpenStreetMap) — excelente compatibilidade no Android APK
  try {
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      clean
    )}&limit=5&lang=pt`;
    const res = await fetch(photonUrl);
    if (res.ok) {
      const json = (await res.json()) as {
        features?: {
          geometry?: { coordinates?: [number, number] };
          properties?: {
            osm_id?: number;
            name?: string;
            city?: string;
            state?: string;
            country?: string;
          };
        }[];
      };
      const mapped: NominatimItem[] = (json.features ?? [])
        .filter((f) => f.geometry?.coordinates?.length === 2)
        .map((f, idx) => {
          const [lon, lat] = f.geometry!.coordinates!;
          const p = f.properties ?? {};
          const parts = [p.name, p.city, p.state, p.country].filter(
            (v, i, arr) => Boolean(v) && arr.indexOf(v) === i
          );
          return {
            place_id: `ph-${p.osm_id ?? idx}-${lat}`,
            display_name: parts.join(', '),
            lat: String(lat),
            lon: String(lon),
          };
        })
        .filter((item) => item.display_name.length > 0);
      return dedupe(mapped);
    }
  } catch {
    // ignora
  }

  return [];
}

interface LocationPickerFieldProps {
  destination: string;
  latitude?: number;
  longitude?: number;
  placeholder?: string;
  modalTitle?: string;
  allowClear?: boolean;
  skipAutoRoute?: boolean;
  onChange: (next: {
    destination: string;
    latitude?: number;
    longitude?: number;
    calculatedRoundTripKm: number;
  }) => void;
}

export function LocationPickerField({
  destination,
  latitude,
  longitude,
  placeholder = 'Destino / endereço (digite para buscar)',
  modalTitle = 'Toque no mapa para selecionar o destino',
  allowClear = false,
  skipAutoRoute = false,
  onChange,
}: LocationPickerFieldProps) {
  const { colors, theme } = useApp();
  const isLight = theme === 'light';
  const [query, setQuery] = useState(destination);
  const [editingName, setEditingName] = useState(false);
  const [suggestions, setSuggestions] = useState<NominatimItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [mapSearch, setMapSearch] = useState('');
  const [mapSuggestions, setMapSuggestions] = useState<NominatimItem[]>([]);
  const [mapSearching, setMapSearching] = useState(false);
  const skipNextMapSearchRef = useRef(false);
  const skipNextSearchRef = useRef(true);
  const inputRef = useRef<TextInput | null>(null);
  const webViewRef = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (destination !== query) {
      skipNextSearchRef.current = true;
      setSuggestions([]);
      setQuery(destination);
    }
  }, [destination]);

  useEffect(() => {
    if (editingName) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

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
        const results = await searchPlacesBrazil(clean);
        setSuggestions(results);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [query, editingName]);

  const applyCoordinates = async (name: string, lat: number, lng: number) => {
    if (skipAutoRoute) {
      onChange({
        destination: name,
        latitude: lat,
        longitude: lng,
        calculatedRoundTripKm: 0,
      });
      return;
    }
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
    setEditingName(false);
    setQuery(shortName);
    setSuggestions([]);
    await applyCoordinates(shortName, Number(item.lat), Number(item.lon));
  };

  useEffect(() => {
    if (!mapModalOpen) return;
    if (skipNextMapSearchRef.current) {
      skipNextMapSearchRef.current = false;
      return;
    }
    const clean = mapSearch.trim();
    if (clean.length < 3) {
      setMapSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setMapSearching(true);
      try {
        const results = await searchPlacesBrazil(clean);
        setMapSuggestions(results);
      } catch {
        setMapSuggestions([]);
      } finally {
        setMapSearching(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [mapSearch, mapModalOpen]);

  const focusMapCoords = (lat: number, lng: number) => {
    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ type: 'focusLocation', lat, lng }),
        '*'
      );
    } else {
      webViewRef.current?.injectJavaScript(
        `window.focusLocation && window.focusLocation(${lat}, ${lng}); true;`
      );
    }
  };

  const handleSelectMapSuggestion = (item: NominatimItem) => {
    const shortName = item.display_name.split(',').slice(0, 2).join(', ');
    skipNextMapSearchRef.current = true;
    setMapSearch(shortName);
    setMapSuggestions([]);
    focusMapCoords(Number(item.lat), Number(item.lon));
  };

  const handleMapSearch = async () => {
    const clean = mapSearch.trim();
    if (clean.length < 2) return;
    setMapSearching(true);
    setMapSuggestions([]);
    try {
      const results = await searchPlacesBrazil(clean);
      const first = results[0];
      if (!first) return;
      focusMapCoords(Number(first.lat), Number(first.lon));
    } finally {
      setMapSearching(false);
    }
  };

  const handleLocateUser = async () => {
    try {
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({
                  type: 'userLocation',
                  lat: pos.coords.latitude,
                  lng: pos.coords.longitude,
                }),
                '*'
              );
            },
            () => {
              window.alert('Não foi possível obter sua localização no navegador.');
            },
            { enableHighAccuracy: true, timeout: 10000 }
          );
        }
        return;
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Permissão de Localização',
          'Libere o acesso ao GPS para ver sua posição no mapa.'
        );
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      webViewRef.current?.injectJavaScript(
        `window.showUserLocation(${pos.coords.latitude}, ${pos.coords.longitude}); true;`
      );
    } catch {
      if (Platform.OS !== 'web') {
        Alert.alert('Localização', 'Não foi possível obter sua posição GPS agora.');
      }
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'web' || !mapModalOpen) return;
    const handler = async (event: MessageEvent) => {
      try {
        const data =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.type === 'pickLocation') {
          const looksLikeCoords = /^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(query.trim());
          const label =
            query.trim() && !looksLikeCoords
              ? query.trim()
              : `${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}`;
          skipNextSearchRef.current = true;
          setQuery(label);
          setSuggestions([]);
          setMapModalOpen(false);
          await applyCoordinates(label, data.lat, data.lng);
        } else if (data?.type === 'requestLocation') {
          handleLocateUser();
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
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #1a1a1a; touch-action: none; }
    .layer-switch {
      position: absolute;
      top: 10px;
      right: 10px;
      z-index: 1000;
      display: flex;
      background: ${isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.88)'};
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      border: 1px solid ${isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.16)'};
      border-radius: 999px;
      padding: 3px;
      gap: 3px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, ${isLight ? '0.15' : '0.35'});
    }
    .layer-opt {
      border: none;
      background: transparent;
      color: ${isLight ? '#334155' : '#CBD5E1'};
      padding: 6px 12px;
      border-radius: 999px;
      font-family: -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    .layer-opt.active {
      background: #2563EB;
      color: #FFFFFF;
      box-shadow: 0 2px 6px rgba(37, 99, 235, 0.45);
    }
    .leaflet-top.leaflet-left {
      top: 10px;
      left: 10px;
    }
    .leaflet-control-zoom.leaflet-bar {
      border: 1px solid ${isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.16)'} !important;
      border-radius: 12px !important;
      overflow: hidden;
      background: ${isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.88)'} !important;
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, ${isLight ? '0.14' : '0.35'}) !important;
    }
    .leaflet-control-zoom.leaflet-bar a {
      width: 36px !important;
      height: 36px !important;
      line-height: 36px !important;
      background: transparent !important;
      color: ${isLight ? '#1E293B' : '#F1F5F9'} !important;
      border-bottom: 1px solid ${isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.12)'} !important;
      font-size: 18px !important;
      font-weight: 600 !important;
      transition: background 0.18s ease, color 0.18s ease;
    }
    .leaflet-control-zoom.leaflet-bar a:last-child {
      border-bottom: none !important;
    }
    .leaflet-control-zoom.leaflet-bar a:hover,
    .leaflet-control-zoom.leaflet-bar a:active {
      background: ${isLight ? 'rgba(37, 99, 235, 0.10)' : 'rgba(59, 130, 246, 0.22)'} !important;
      color: #2563EB !important;
    }
    .locate-wrap {
      margin-top: 8px !important;
      border: none !important;
      background: transparent !important;
      box-shadow: none !important;
    }
    .locate-btn {
      width: 38px !important;
      height: 38px !important;
      background: ${isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(15, 23, 42, 0.90)'} !important;
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      border: 1px solid ${isLight ? 'rgba(37, 99, 235, 0.28)' : 'rgba(96, 165, 250, 0.35)'} !important;
      border-radius: 12px !important;
      display: flex !important;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      color: ${isLight ? '#2563EB' : '#60A5FA'} !important;
      box-shadow: 0 4px 12px rgba(0, 0, 0, ${isLight ? '0.15' : '0.38'}) !important;
      transition: transform 0.15s ease, background 0.2s ease, box-shadow 0.2s ease;
      padding: 0;
    }
    .locate-btn:active {
      transform: scale(0.93);
      background: #2563EB !important;
      color: #FFFFFF !important;
    }
    .locate-btn.active {
      background: #2563EB !important;
      border-color: #2563EB !important;
      color: #FFFFFF !important;
      box-shadow: 0 4px 14px rgba(37, 99, 235, 0.48) !important;
    }
    @keyframes gpsPulse {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.12); opacity: 0.7; }
    }
    .locate-btn.locating svg {
      animation: gpsPulse 0.9s ease-in-out infinite;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div class="layer-switch">
    <button id="btn-osm" class="layer-opt active" onclick="setBase('osm')">Mapa</button>
    <button id="btn-sat" class="layer-opt" onclick="setBase('sat')">Satélite</button>
  </div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    const singleWorldBounds = L.latLngBounds([-85, -180], [85, 180]);
    const map = L.map('map', {
      minZoom: 4,
      maxZoom: 19,
      worldCopyJump: false,
      maxBounds: singleWorldBounds,
      maxBoundsViscosity: 1.0,
    }).setView([${initLat}, ${initLng}], 8);
    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OSM',
      noWrap: true,
      bounds: singleWorldBounds,
      maxZoom: 19,
    });
    const sat = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
      attribution: '© Google',
      noWrap: true,
      bounds: singleWorldBounds,
      maxZoom: 19,
    });
    osm.addTo(map);
    let marker = L.marker([${initLat}, ${initLng}]).addTo(map);

    function setBase(type) {
      const btnOsm = document.getElementById('btn-osm');
      const btnSat = document.getElementById('btn-sat');
      if (type === 'sat') {
        if (map.hasLayer(osm)) map.removeLayer(osm);
        if (!map.hasLayer(sat)) sat.addTo(map);
        btnSat.classList.add('active');
        btnOsm.classList.remove('active');
      } else {
        if (map.hasLayer(sat)) map.removeLayer(sat);
        if (!map.hasLayer(osm)) osm.addTo(map);
        btnOsm.classList.add('active');
        btnSat.classList.remove('active');
      }
    }

    function sendToApp(obj) {
      const msg = JSON.stringify(obj);
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(msg);
      else if (window.parent) window.parent.postMessage(msg, '*');
    }

    let locateBtnEl = null;
    const LocateControl = L.Control.extend({
      options: { position: 'topleft' },
      onAdd: function() {
        const container = L.DomUtil.create('div', 'leaflet-bar locate-wrap');
        const btn = L.DomUtil.create('a', 'locate-btn', container);
        locateBtnEl = btn;
        btn.href = '#';
        btn.title = 'Minha localização';
        btn.setAttribute('aria-label', 'Minha localização');
        btn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/></svg>';
        L.DomEvent.disableClickPropagation(container);
        L.DomEvent.on(btn, 'click', function(e) {
          L.DomEvent.preventDefault(e);
          btn.classList.add('locating');
          sendToApp({ type: 'requestLocation' });
        });
        return container;
      }
    });
    map.addControl(new LocateControl());

    let userDot = null;
    let userHalo = null;
    window.showUserLocation = function(lat, lng) {
      if (locateBtnEl) {
        locateBtnEl.classList.remove('locating');
        locateBtnEl.classList.add('active');
      }
      if (userDot) map.removeLayer(userDot);
      if (userHalo) map.removeLayer(userHalo);
      userHalo = L.circleMarker([lat, lng], {
        radius: 16, fillColor: '#3B82F6', color: '#3B82F6', weight: 1, opacity: 0.35, fillOpacity: 0.2
      }).addTo(map);
      userDot = L.circleMarker([lat, lng], {
        radius: 7, fillColor: '#2563EB', color: '#ffffff', weight: 3, fillOpacity: 1
      }).addTo(map).bindPopup('<b>Você está aqui</b>').openPopup();
      map.flyTo([lat, lng], 15, { duration: 1.0 });
    };

    window.focusLocation = function(lat, lng) {
      map.flyTo([lat, lng], 13, { duration: 0.9 });
    };

    window.addEventListener('message', function(ev) {
      try {
        const d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
        if (d && d.type === 'userLocation') window.showUserLocation(d.lat, d.lng);
        else if (d && d.type === 'focusLocation') window.focusLocation(d.lat, d.lng);
      } catch (e) {}
    });

    map.on('click', (e) => {
      const { lat, lng } = e.latlng;
      marker.setLatLng([lat, lng]);
      sendToApp({ type: 'pickLocation', lat, lng });
    });
  </script>
</body>
</html>`;
  }, [latitude, longitude, isLight]);

  const handleWebViewPick = async (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data?.type === 'pickLocation') {
        const looksLikeCoords = /^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(query.trim());
        const label =
          query.trim() && !looksLikeCoords
            ? query.trim()
            : `${data.lat.toFixed(4)}, ${data.lng.toFixed(4)}`;
        skipNextSearchRef.current = true;
        setQuery(label);
        setSuggestions([]);
        setMapModalOpen(false);
        await applyCoordinates(label, data.lat, data.lng);
      } else if (data?.type === 'requestLocation') {
        handleLocateUser();
      }
    } catch {
      // ignora
    }
  };

  const hasCoords =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    (latitude !== 0 || longitude !== 0);

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.inputRow,
          {
            backgroundColor: colors.inputBg,
            borderColor: editingName ? colors.accent : colors.border,
          },
        ]}
      >
        {editingName ? (
          <Pencil size={15} color={colors.accent} />
        ) : (
          <Search size={16} color={colors.textSubtle} />
        )}
        <TextInput
          ref={inputRef}
          style={[styles.input, { color: colors.text }]}
          placeholder={
            editingName
              ? 'Digite o nome desejado para este local'
              : placeholder
          }
          placeholderTextColor={colors.textSubtle}
          value={query}
          returnKeyType={editingName ? 'done' : 'search'}
          onSubmitEditing={() => {
            if (editingName) {
              skipNextSearchRef.current = true;
              setEditingName(false);
            }
          }}
          onChangeText={(txt) => {
            setQuery(txt);
            onChange({
              destination: txt,
              latitude: hasCoords ? latitude : undefined,
              longitude: hasCoords ? longitude : undefined,
              calculatedRoundTripKm: 0,
            });
          }}
        />
        {!editingName && searching && (
          <ActivityIndicator size="small" color={colors.accent} />
        )}
        {editingName ? (
          <Pressable
            onPress={() => {
              skipNextSearchRef.current = true;
              setEditingName(false);
            }}
            style={[styles.mapPickBtn, { backgroundColor: colors.accent }]}
          >
            <Check size={14} color="#fff" />
            <Text style={[styles.mapPickText, { color: '#fff' }]}>OK</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => {
              setEditingName(false);
              setMapModalOpen(true);
            }}
            style={[styles.mapPickBtn, { backgroundColor: colors.accentSoft }]}
          >
            <MapPin size={15} color={colors.accent} />
            <Text style={[styles.mapPickText, { color: colors.accent }]}>Mapa</Text>
          </Pressable>
        )}
      </View>

      {hasCoords && (
        <View style={styles.coordsInfoRow}>
          <Text
            style={[
              styles.coordsInfoText,
              { color: editingName ? colors.accent : colors.textSubtle },
            ]}
          >
            {editingName
              ? 'Editando nome (não altera o ponto marcado no mapa)'
              : `Ponto no mapa: ${latitude!.toFixed(4)}, ${longitude!.toFixed(4)}`}
          </Text>
          <View style={styles.coordsActions}>
            <Pressable
              onPress={() => {
                if (editingName) {
                  skipNextSearchRef.current = true;
                  setEditingName(false);
                } else {
                  skipNextSearchRef.current = true;
                  setSuggestions([]);
                  setSearching(false);
                  setEditingName(true);
                  setTimeout(() => inputRef.current?.focus(), 60);
                }
              }}
              style={[
                styles.editNameBtn,
                {
                  backgroundColor: editingName ? colors.accent : colors.accentSoft,
                },
              ]}
              hitSlop={6}
            >
              {editingName ? (
                <Check size={11} color="#fff" />
              ) : (
                <Pencil size={11} color={colors.accent} />
              )}
              <Text
                style={[
                  styles.editNameText,
                  { color: editingName ? '#fff' : colors.accent },
                ]}
              >
                {editingName ? 'Concluir' : 'Editar nome'}
              </Text>
            </Pressable>
            {allowClear && (
              <Pressable
                onPress={() => {
                  skipNextSearchRef.current = true;
                  setEditingName(false);
                  setQuery('');
                  setSuggestions([]);
                  onChange({
                    destination: '',
                    latitude: undefined,
                    longitude: undefined,
                    calculatedRoundTripKm: 0,
                  });
                }}
                hitSlop={6}
              >
                <Text style={[styles.clearPointText, { color: colors.danger }]}>
                  Limpar
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      )}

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

      <Modal
        visible={mapModalOpen}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="slide"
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
                {modalTitle}
              </Text>
              <Pressable onPress={() => setMapModalOpen(false)}>
                <X size={22} color={colors.textSubtle} />
              </Pressable>
            </View>
            <View
              style={[
                styles.inputRow,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.border,
                  marginBottom: 10,
                },
              ]}
            >
              <Search size={15} color={colors.textSubtle} />
              <TextInput
                style={[styles.input, { color: colors.text, paddingVertical: 8 }]}
                placeholder="Buscar cidade no mapa (ex: Pedro II)"
                placeholderTextColor={colors.textSubtle}
                value={mapSearch}
                onChangeText={setMapSearch}
                onSubmitEditing={handleMapSearch}
                returnKeyType="search"
              />
              {mapSearching ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <Pressable
                  onPress={handleMapSearch}
                  style={[styles.mapPickBtn, { backgroundColor: colors.accentSoft }]}
                >
                  <Text style={[styles.mapPickText, { color: colors.accent }]}>Ir</Text>
                </Pressable>
              )}
            </View>
            {mapSuggestions.length > 0 && (
              <View
                style={[
                  styles.suggestionsBox,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.border,
                    marginTop: -6,
                    marginBottom: 10,
                  },
                ]}
              >
                <ScrollView style={{ maxHeight: 130 }}>
                  {mapSuggestions.map((item) => (
                    <Pressable
                      key={`map-${item.place_id}`}
                      onPress={() => handleSelectMapSuggestion(item)}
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
            <View style={styles.mapFrame}>
              {Platform.OS === 'web' ? (
                <iframe
                  ref={iframeRef}
                  title="Selecionar Local"
                  srcDoc={pickerHtml}
                  style={{ width: '100%', height: '100%', border: 'none' }}
                />
              ) : (
                <WebView
                  ref={(node) => {
                    webViewRef.current = node;
                  }}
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
  coordsInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 5,
    paddingHorizontal: 4,
  },
  coordsInfoText: { fontSize: 10.5, flex: 1 },
  coordsActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editNameBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  editNameText: { fontSize: 11, fontWeight: '700' },
  clearPointText: { fontSize: 11, fontWeight: '700' },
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
