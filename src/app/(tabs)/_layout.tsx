import { Slot, usePathname, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Compass, MapPin, Menu, Moon, Settings, Shield, Sun, Users, X } from 'lucide-react-native';
import { useApp } from '../../contexts/AppContext';
import { formatRiderLabel } from '../../types/models';

const BASE_MENU_ITEMS = [
  { label: 'Mapa & Resumo', path: '/(tabs)', match: '/', icon: MapPin },
  { label: 'Rotas & Viagens', path: '/(tabs)/trips', match: '/trips', icon: Compass },
  { label: 'Integrantes', path: '/(tabs)/riders', match: '/riders', icon: Users },
  { label: 'Ajustes', path: '/(tabs)/settings', match: '/settings', icon: Settings },
] as const;

export default function AppDrawerLayout() {
  const { colors, theme, toggleTheme, currentUser, isLeader } = useApp();
  const menuItems = isLeader
    ? [
        BASE_MENU_ITEMS[0],
        BASE_MENU_ITEMS[1],
        BASE_MENU_ITEMS[2],
        { label: 'Liderança', path: '/(tabs)/leaders' as const, match: '/leaders', icon: Shield },
        BASE_MENU_ITEMS[3],
      ]
    : [...BASE_MENU_ITEMS];
  const [drawerOpen, setDrawerOpen] = useState(false);
  const slideX = useRef(new Animated.Value(-280)).current;
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    Animated.timing(slideX, {
      toValue: drawerOpen ? 0 : -280,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [drawerOpen]);

  const navigateTo = (path: string) => {
    setDrawerOpen(false);
    router.push(path as never);
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
      {/* Barra superior fixa em todas as telas */}
      <View
        style={[
          styles.header,
          { backgroundColor: colors.tabBar, borderBottomColor: colors.border },
        ]}
      >
        <View style={styles.headerLeft}>
          <Pressable
            onPress={() => setDrawerOpen(true)}
            style={[
              styles.iconBtn,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Menu size={20} color={colors.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            Riders Free
          </Text>
        </View>

        <Pressable
          onPress={toggleTheme}
          style={[
            styles.iconBtn,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          {theme === 'dark' ? (
            <Sun size={18} color={colors.accent} />
          ) : (
            <Moon size={18} color={colors.accent} />
          )}
        </Pressable>
      </View>

      {/* Conteúdo da tela ativa */}
      <View style={styles.content}>
        <Slot />
      </View>

      {/* Menu Lateral (Drawer) */}
      <Modal
        visible={drawerOpen}
        transparent
        animationType="none"
        onRequestClose={() => setDrawerOpen(false)}
      >
        <View style={styles.drawerOverlay}>
          <Animated.View
            style={[
              styles.drawerPanel,
              {
                backgroundColor: colors.card,
                borderRightColor: colors.border,
                transform: [{ translateX: slideX }],
              },
            ]}
          >
            <View style={[styles.drawerHeader, { borderBottomColor: colors.border }]}>
              <View style={styles.drawerBrand}>
                <View style={styles.logoBadgeDark}>
                  <Image
                    source={
                      currentUser?.avatar_url
                        ? { uri: currentUser.avatar_url }
                        : require('../../../assets/logo-riders-free.png')
                    }
                    style={currentUser?.avatar_url ? styles.drawerAvatar : styles.drawerLogo}
                    resizeMode={currentUser?.avatar_url ? 'cover' : 'contain'}
                  />
                </View>
                <View>
                  <Text style={[styles.drawerTitle, { color: colors.text }]}>
                    Riders Free
                  </Text>
                  <Text style={[styles.drawerSub, { color: colors.textSubtle }]}>
                    {formatRiderLabel(currentUser)}
                  </Text>
                </View>
              </View>

              <Pressable onPress={() => setDrawerOpen(false)}>
                <X size={20} color={colors.textSubtle} />
              </Pressable>
            </View>

            <View style={styles.menuList}>
              {menuItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.match === '/'
                    ? pathname === '/' || pathname === '/index'
                    : pathname.includes(item.match);

                return (
                  <Pressable
                    key={item.path}
                    onPress={() => navigateTo(item.path)}
                    style={[
                      styles.menuItem,
                      active && { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <Icon
                      size={20}
                      color={active ? colors.accent : colors.textMuted}
                    />
                    <Text
                      style={[
                        styles.menuLabel,
                        { color: active ? colors.accent : colors.text },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Animated.View>

          <Pressable
            style={styles.backdrop}
            onPress={() => setDrawerOpen(false)}
          />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    height: 58,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBtn: {
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  content: { flex: 1 },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  drawerPanel: {
    width: 270,
    height: '100%',
    borderRightWidth: 1,
    paddingTop: 18,
    paddingHorizontal: 14,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 16,
    marginBottom: 14,
    borderBottomWidth: 1,
  },
  drawerBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoBadgeDark: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  drawerLogo: {
    width: 38,
    height: 38,
  },
  drawerAvatar: {
    width: 46,
    height: 46,
    borderRadius: 12,
  },
  drawerTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  drawerSub: {
    fontSize: 12,
  },
  menuList: {
    gap: 6,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  menuLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
});
