import * as Location from 'expo-location';
import React, { useEffect, useMemo, useRef } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { useApp } from '../contexts/AppContext';
import { Trip } from '../types/models';
import { formatBrDate } from './DateTimePickerField';
import { RouteOrigin, TERESINA_COORDS } from '../utils/routing';

interface InteractiveMapProps {
  trips: Trip[];
  selectedTripId?: string | null;
  selectedTripCalculatedKm?: number | null;
  routeCoordinates?: [number, number][];
  origin?: RouteOrigin | null;
  onSelectTrip?: (tripId: string) => void;
  onInteractionChange?: (active: boolean) => void;
  height?: number;
}

export function InteractiveMap({
  trips,
  selectedTripId,
  selectedTripCalculatedKm = null,
  routeCoordinates = [],
  origin = null,
  onSelectTrip,
  onInteractionChange,
  height = 350,
}: InteractiveMapProps) {
  const { theme } = useApp();
  const isLight = theme === 'light';
  const webViewRef = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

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
          'Libere a permissão de GPS para mostrar onde você está no mapa.'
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
    if (Platform.OS !== 'web') return;

    const handler = (event: MessageEvent) => {
      try {
        const data =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.type === 'selectTrip' && data.tripId && onSelectTrip) {
          onSelectTrip(data.tripId);
        } else if (data?.type === 'requestLocation') {
          handleLocateUser();
        }
      } catch {
        // ignora mensagens externas
      }
    };

    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onSelectTrip]);

  const htmlContent = useMemo(() => {
    const tripMarkers: {
      id: string;
      lat: number;
      lng: number;
      title: string;
      subtitle: string;
      kind: string;
      selected: boolean;
    }[] = [];

    trips.forEach((t) => {
      const isSelected = t.id === selectedTripId;
      const shownKm =
        isSelected && typeof selectedTripCalculatedKm === 'number'
          ? selectedTripCalculatedKm
          : t.distance_km;
      const subtitle = `${t.status === 'completed' ? 'Realizada' : t.status === 'planned' ? 'Marcada' : 'Intenção'} • ${shownKm} km • ${formatBrDate(t.trip_date)}`;

      const extraWaypoints = t.waypoints ?? [];
      if (typeof t.latitude === 'number' && typeof t.longitude === 'number') {
        tripMarkers.push({
          id: t.id,
          lat: t.latitude,
          lng: t.longitude,
          title:
            extraWaypoints.length > 0
              ? `${t.title} (1ª Parada: ${t.destination_name})`
              : t.title,
          subtitle,
          kind: t.status,
          selected: isSelected,
        });
      }

      extraWaypoints.forEach((wp, idx) => {
        const isFinal = idx === extraWaypoints.length - 1;
        tripMarkers.push({
          id: t.id,
          lat: wp.latitude,
          lng: wp.longitude,
          title: isFinal
            ? `${t.title} (Destino Final: ${wp.name})`
            : `${t.title} (${idx + 2}ª Parada: ${wp.name})`,
          subtitle,
          kind: t.status,
          selected: isSelected,
        });
      });
    });

    const activeOrigin =
      origin &&
      typeof origin.latitude === 'number' &&
      typeof origin.longitude === 'number' &&
      Number.isFinite(origin.latitude) &&
      Number.isFinite(origin.longitude)
        ? {
            latitude: origin.latitude,
            longitude: origin.longitude,
            name: origin.name?.trim() || 'Ponto de Encontro',
            isCustom: true,
          }
        : { ...TERESINA_COORDS, isCustom: false };

    const payload = JSON.stringify(tripMarkers);
    const routeJson = JSON.stringify(routeCoordinates);
    const originJson = JSON.stringify([
      activeOrigin.latitude,
      activeOrigin.longitude,
    ]);
    const originPopupJson = JSON.stringify(
      activeOrigin.isCustom
        ? `<b>${activeOrigin.name}</b><br/>Ponto de encontro / saída`
        : '<b>Padaria Arte Pão</b><br/>Ponto de partida (Teresina)'
    );

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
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
    const originCoords = ${originJson};
    const singleWorldBounds = L.latLngBounds([-85, -180], [85, 180]);
    const map = L.map('map', {
      zoomControl: true,
      minZoom: 4,
      maxZoom: 19,
      worldCopyJump: false,
      maxBounds: singleWorldBounds,
      maxBoundsViscosity: 1.0,
    }).setView(originCoords, 6);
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
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(msg);
      } else if (window.parent) {
        window.parent.postMessage(msg, '*');
      }
    }

    // Controle de GPS moderno logo abaixo do + e -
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

    let userMarker = null;
    let userHalo = null;
    window.showUserLocation = function(lat, lng) {
      if (locateBtnEl) {
        locateBtnEl.classList.remove('locating');
        locateBtnEl.classList.add('active');
      }
      if (userMarker) map.removeLayer(userMarker);
      if (userHalo) map.removeLayer(userHalo);
      userHalo = L.circleMarker([lat, lng], {
        radius: 16,
        fillColor: '#3B82F6',
        color: '#3B82F6',
        weight: 1,
        opacity: 0.35,
        fillOpacity: 0.2
      }).addTo(map);
      userMarker = L.circleMarker([lat, lng], {
        radius: 7,
        fillColor: '#2563EB',
        color: '#ffffff',
        weight: 3,
        fillOpacity: 1
      }).addTo(map).bindPopup('<b>Você está aqui</b>').openPopup();
      map.flyTo([lat, lng], 15, { duration: 1.0 });
    };

    window.addEventListener('message', function(ev) {
      try {
        const d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
        if (d && d.type === 'userLocation') {
          window.showUserLocation(d.lat, d.lng);
        }
      } catch (e) {}
    });

    // Ponto de partida (Ponto de Encontro ou Padaria Arte Pão)
    const originPopupHtml = ${originPopupJson};
    L.circleMarker(originCoords, {
      radius: 7,
      fillColor: '#2563EB',
      color: '#ffffff',
      weight: 2,
      fillOpacity: 1
    }).addTo(map).bindPopup(originPopupHtml);

    const routeCoords = ${routeJson};
    if (routeCoords.length > 1) {
      const poly = L.polyline(routeCoords, {
        color: '#3B82F6',
        weight: 4,
        opacity: 0.9
      }).addTo(map);
      map.fitBounds(poly.getBounds(), { padding: [36, 36] });
    }

    const colorMap = {
      completed: '#0EA5E9',
      planned: '#F59E0B',
      intention: '#A855F7'
    };

    const items = ${payload};
    items.forEach(item => {
      const color = colorMap[item.kind] || '#3B82F6';
      const marker = L.circleMarker([item.lat, item.lng], {
        radius: item.selected ? 11 : 8,
        fillColor: color,
        color: item.selected ? '#2563EB' : '#ffffff',
        weight: item.selected ? 3 : 2,
        opacity: 1,
        fillOpacity: 0.95
      }).addTo(map);

      const popupHtml = '<b>' + item.title + '</b><br/>' + item.subtitle;
      marker.on('click', () => {
        L.popup({ offset: [0, -6] })
          .setLatLng(marker.getLatLng())
          .setContent(popupHtml)
          .openOn(map);
        sendToApp({ type: 'selectTrip', tripId: item.id });
      });

      if (item.selected) {
        L.popup({ offset: [0, -6], autoPan: false })
          .setLatLng(marker.getLatLng())
          .setContent(popupHtml)
          .openOn(map);
      }
    });
  </script>
</body>
</html>`;
  }, [trips, selectedTripId, selectedTripCalculatedKm, routeCoordinates, origin, isLight]);

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data?.type === 'selectTrip' && data.tripId && onSelectTrip) {
        onSelectTrip(data.tripId);
      } else if (data?.type === 'requestLocation') {
        handleLocateUser();
      } else if (data?.type === 'mapTouch' && onInteractionChange) {
        onInteractionChange(Boolean(data.active));
      }
    } catch {
      // ignora
    }
  };

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, { height }]}>
        <iframe
          ref={iframeRef}
          title="Riders Free Mapa"
          srcDoc={htmlContent}
          style={{ width: '100%', height: '100%', border: 'none', borderRadius: 14 }}
        />
      </View>
    );
  }

  return (
    <View
      style={[styles.container, { height }]}
      onTouchStart={() => onInteractionChange?.(true)}
      onTouchEnd={() => onInteractionChange?.(false)}
      onTouchCancel={() => onInteractionChange?.(false)}
    >
      <WebView
        ref={(node) => {
          webViewRef.current = node;
        }}
        originWhitelist={['*']}
        source={{ html: htmlContent }}
        style={styles.webview}
        onMessage={handleWebViewMessage}
        javaScriptEnabled
        domStorageEnabled
        nestedScrollEnabled
        scrollEnabled={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});
