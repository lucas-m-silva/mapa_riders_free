import React, { useEffect, useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { useApp } from '../contexts/AppContext';
import { Trip } from '../types/models';
import { TERESINA_COORDS } from '../utils/routing';

interface InteractiveMapProps {
  trips: Trip[];
  selectedTripId?: string | null;
  routeCoordinates?: [number, number][];
  onSelectTrip?: (tripId: string) => void;
  height?: number;
}

export function InteractiveMap({
  trips,
  selectedTripId,
  routeCoordinates = [],
  onSelectTrip,
  height = 350,
}: InteractiveMapProps) {
  const { theme } = useApp();
  const isLight = theme === 'light';
  useEffect(() => {
    if (Platform.OS !== 'web' || !onSelectTrip) return;

    const handler = (event: MessageEvent) => {
      try {
        const data =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.type === 'selectTrip' && data.tripId) {
          onSelectTrip(data.tripId);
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
      const subtitle = `${t.status === 'completed' ? 'Realizada' : t.status === 'planned' ? 'Marcada' : 'Intenção'} • ${t.distance_km} km • ${t.trip_date}`;
      const isSelected = t.id === selectedTripId;

      if (typeof t.latitude === 'number' && typeof t.longitude === 'number') {
        tripMarkers.push({
          id: t.id,
          lat: t.latitude,
          lng: t.longitude,
          title: t.title,
          subtitle,
          kind: t.status,
          selected: isSelected,
        });
      }

      (t.waypoints ?? []).forEach((wp, idx) => {
        tripMarkers.push({
          id: t.id,
          lat: wp.latitude,
          lng: wp.longitude,
          title: `${t.title} (Parada ${idx + 2}: ${wp.name})`,
          subtitle,
          kind: t.status,
          selected: isSelected,
        });
      });
    });

    const payload = JSON.stringify(tripMarkers);
    const routeJson = JSON.stringify(routeCoordinates);
    const teresinaJson = JSON.stringify([
      TERESINA_COORDS.latitude,
      TERESINA_COORDS.longitude,
    ]);

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #1a1a1a; }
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
    const teresina = ${teresinaJson};
    const map = L.map('map', { zoomControl: true }).setView([-5.2, -42.2], 6);
    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OSM' });
    const sat = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { attribution: '© Google' });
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

    function notifyParent(tripId) {
      const msg = JSON.stringify({ type: 'selectTrip', tripId });
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(msg);
      } else if (window.parent) {
        window.parent.postMessage(msg, '*');
      }
    }

    // Ponto central: Teresina
    L.circleMarker(teresina, {
      radius: 7,
      fillColor: '#2563EB',
      color: '#ffffff',
      weight: 2,
      fillOpacity: 1
    }).addTo(map).bindPopup('<b>Teresina (Ponto Central)</b>');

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
        notifyParent(item.id);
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
  }, [trips, selectedTripId, routeCoordinates, isLight]);

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    if (!onSelectTrip) return;
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data?.type === 'selectTrip' && data.tripId) {
        onSelectTrip(data.tripId);
      }
    } catch {
      // ignora
    }
  };

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, { height }]}>
        <iframe
          title="Riders Free Mapa"
          srcDoc={htmlContent}
          style={{ width: '100%', height: '100%', border: 'none', borderRadius: 14 }}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { height }]}>
      <WebView
        originWhitelist={['*']}
        source={{ html: htmlContent }}
        style={styles.webview}
        onMessage={handleWebViewMessage}
        javaScriptEnabled
        domStorageEnabled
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
