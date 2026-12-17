import { Slot, usePathname, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BarChart3, Clock, Compass, MapPin, Menu, Moon, RefreshCw, Settings, Shield, Sun, Users, Wrench, X } from 'lucide-react-native';
import { useApp } from '../../contexts/AppContext';
import { formatRiderLabel, toImageSource } from '../../types/models';
import { APP_VERSION } from '../../utils/version';

const BASE_MENU_ITEMS = [
  { label: 'Mapa & Resumo', path: '/(tabs)', match: '/', icon: MapPin },
  { label: 'Rotas & Viagens', path: '/(tabs)/trips', match: '/trips', icon: Compass },
  { label: 'Manutenção', path: '/(tabs)/maintenance', match: '/maintenance', icon: Wrench },
  { label: 'Integrantes', path: '/(tabs)/riders', match: '/riders', icon: Users },
  { label: 'Ajustes', path: '/(tabs)/settings', match: '/settings', icon: Settings },
] as const;

export default function AppDrawerLayout() {
  const { colors, theme, toggleTheme, currentUser, isLeader, isMetricsAdmin, isPendingMemberApproval, refreshData } = useApp();
  const insets = useSafeAreaInsets();
  const menuItems = [
    BASE_MENU_ITEMS[0],
    BASE_MENU_ITEMS[1],
    BASE_MENU_ITEMS[2],
    BASE_MENU_ITEMS[3],
    ...(isLeader
      ? [{ label: 'Liderança', path: '/(tabs)/leaders' as const, match: '/leaders', icon: Shield }]
      : []),
    ...(isMetricsAdmin
      ? [{ label: 'Métricas', path: '/(tabs)/metrics' as const, match: '/metrics', icon: BarChart3 }]
      : []),
    BASE_MENU_ITEMS[4],
  ];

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
    <View style={[styles.root, { backgroundColor: colors.bg, paddingBottom: insets.bottom }]}>
      {/* Barra superior fixa respeitando a status bar do Android/iOS */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.tabBar,
            borderBottomColor: colors.border,
            paddingTop: insets.top,
            height: 58 + insets.top,
          },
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

      {/* Banner fixo quando o usuário está aguardando aprovação da liderança */}
      {isPendingMemberApproval && (
        <View
          style={[
            styles.pendingBanner,
            {
              backgroundColor: theme === 'dark' ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7',
              borderBottomColor: theme === 'dark' ? 'rgba(245, 158, 11, 0.4)' : '#F59E0B',
            },
          ]}
        >
          <Clock size={18} color={theme === 'dark' ? '#FBBF24' : '#B45309'} />
          <View style={styles.pendingBannerTextWrap}>
            <Text
              style={[
                styles.pendingBannerTitle,
                { color: theme === 'dark' ? '#FDE68A' : '#92400E' },
              ]}
            >
              Aguardando aprovação do líder
            </Text>
            <Text
              style={[
                styles.pendingBannerSub,
                { color: theme === 'dark' ? '#FCD34D' : '#B45309' },
              ]}
            >
              Seu cadastro está em análise. Assim que for aprovado, seu acesso completo será liberado.
            </Text>
          </View>
          <Pressable
            onPress={refreshData}
            style={[
              styles.pendingRefreshBtn,
              {
                borderColor: theme === 'dark' ? 'rgba(251, 191, 36, 0.45)' : '#D97706',
                backgroundColor: theme === 'dark' ? 'rgba(245, 158, 11, 0.18)' : '#FDE68A',
              },
            ]}
          >
            <RefreshCw size={14} color={theme === 'dark' ? '#FDE68A' : '#92400E'} />
          </Pressable>
        </View>
      )}

      {/* Conteúdo da tela ativa */}
      <View style={styles.content}>
        <Slot />
      </View>

      {/* Menu Lateral (Drawer) cobrindo 100% da altura da tela */}
      <Modal
        visible={drawerOpen}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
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
                paddingTop: Math.max(insets.top, 16) + 8,
                paddingBottom: Math.max(insets.bottom, 16) + 8,
                transform: [{ translateX: slideX }],
              },
            ]}
          >
            <View style={[styles.drawerHeader, { borderBottomColor: colors.border }]}>
              <Pressable
                style={styles.drawerBrand}
                onPress={() => navigateTo('/(tabs)/settings')}
              >
                <View style={styles.logoBadgeDark}>
                  <Image
                    source={
                      currentUser?.avatar_url
                        ? toImageSource(currentUser.avatar_url)
                        : require('../../../assets/logo-riders-free.png')
                    }
                    style={currentUser?.avatar_url ? styles.drawerAvatar : styles.drawerLogo}
                    resizeMode={currentUser?.avatar_url ? 'cover' : 'contain'}
                  />
                </View>
                <View style={{ flexShrink: 1 }}>
                  <Text style={[styles.drawerTitle, { color: colors.text }]}>
                    Riders Free
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.drawerSub, { color: colors.textSubtle }]}
                  >
                    {formatRiderLabel(currentUser)}
                  </Text>
                </View>
              </Pressable>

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

            <View style={[styles.drawerFooter, { borderTopColor: colors.border }]}>
              <Text style={[styles.footerVersion, { color: colors.textMuted }]}>
                Versão {APP_VERSION} • Beta
              </Text>
              <Text style={[styles.footerDev, { color: colors.textSubtle }]}>
                Desenvolvido por Lucas Mendes
              </Text>
            </View>
          </Animated.View>

          <Pressable
            style={styles.backdrop}
            onPress={() => setDrawerOpen(false)}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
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
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  pendingBannerTextWrap: {
    flex: 1,
  },
  pendingBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  pendingBannerSub: {
    fontSize: 11,
    marginTop: 1,
    lineHeight: 15,
  },
  pendingRefreshBtn: {
    padding: 8,
    borderRadius: 9,
    borderWidth: 1,
  },
  content: { flex: 1 },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  backdrop: {
    flex: 1,
  },
  drawerPanel: {
    width: 280,
    alignSelf: 'stretch',
    borderRightWidth: 1,
    paddingHorizontal: 14,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 16,
    marginBottom: 14,
    borderBottomWidth: 1,
    gap: 8,
  },
  drawerBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  logoBadgeDark: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    overflow: 'hidden',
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
    flex: 1,
  },
  drawerFooter: {
    borderTopWidth: 1,
    paddingTop: 14,
    alignItems: 'center',
    gap: 2,
  },
  footerVersion: {
    fontSize: 12,
    fontWeight: '700',
  },
  footerDev: {
    fontSize: 11,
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
