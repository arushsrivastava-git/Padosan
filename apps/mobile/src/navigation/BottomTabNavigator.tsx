import { Ionicons } from "@expo/vector-icons";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { NavigationContainer } from "@react-navigation/native";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuthStore } from "@padosan/client";

import tailwindConfig from "../../../../tailwind.config";
import { FeedLayout } from "../components/feed/FeedLayout";
import {
  fontFamilies,
  PadosanText,
  usePadosanFonts,
} from "../theme/typography";

type RootTabParamList = {
  Home: undefined;
};

type TabIconName = keyof typeof Ionicons.glyphMap;

const Tab = createBottomTabNavigator<RootTabParamList>();

const colors = tailwindConfig.theme.extend.colors as Record<string, string>;

function withAlpha(hexColor: string, alpha: number) {
  const normalized = hexColor.replace("#", "");
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);

  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

const tabIcons: Record<
  keyof RootTabParamList,
  { focused: TabIconName; idle: TabIconName }
> = {
  Home: { focused: "home", idle: "home-outline" },
};

function NeighborhoodHeader() {
  const user = useAuthStore((state) => state.user);
  const neighborhoodLabel = user?.neighborhoodId ? "Verified Mohalla" : "Choose your mohalla";

  return (
    <View className="flex-row items-center justify-between bg-app-bg px-4 pb-3 pt-2">
      {/* The header displays only authenticated neighborhood state until a real
         neighborhood-switching flow exists. */}
      <View
        accessibilityLabel="Current neighborhood"
        className="min-h-11 flex-row items-center rounded-md bg-white px-4"
        style={styles.softSurface}
      >
        <Ionicons name="shield-checkmark" size={18} color={colors["brand-primary"]} />
        <PadosanText className="ml-2 text-base text-main" weight="semiBold">
          {neighborhoodLabel}
        </PadosanText>
      </View>
    </View>
  );
}

function MobileFeedScreen() {
  return (
    <SafeAreaView className="flex-1 bg-app-bg" edges={["top"]}>
      <NeighborhoodHeader />
      <FeedLayout />
    </SafeAreaView>
  );
}

function renderTabIcon(routeName: keyof RootTabParamList, focused: boolean, color: string) {
  const iconSet = tabIcons[routeName];
  const iconName = focused ? iconSet.focused : iconSet.idle;

  return <Ionicons name={iconName} size={22} color={color} />;
}

export function BottomTabNavigator() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors["brand-primary"],
        tabBarInactiveTintColor: colors["text-sub"],
        tabBarLabelStyle: styles.tabLabel,
        tabBarStyle: styles.tabBar,
        tabBarIcon: ({ focused, color }) =>
          renderTabIcon(route.name as keyof RootTabParamList, focused, color),
      })}
    >
      <Tab.Screen name="Home" component={MobileFeedScreen} />
    </Tab.Navigator>
  );
}

export function MobileNavigationRoot() {
  const [fontsLoaded] = usePadosanFonts();

  if (!fontsLoaded) {
    return null;
  }

  return (
    <NavigationContainer>
      <BottomTabNavigator />
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  softSurface: {
    shadowColor: colors["text-main"],
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 3,
  },
  tabBar: {
    backgroundColor: "white",
    borderTopColor: withAlpha(colors["text-sub"], 0.14),
    borderTopWidth: StyleSheet.hairlineWidth,
    height: 72,
    paddingBottom: 10,
    paddingTop: 8,
    shadowColor: colors["text-main"],
    shadowOffset: { width: 0, height: -10 },
    shadowOpacity: 0.06,
    shadowRadius: 24,
    elevation: 8,
  },
  tabLabel: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 11,
    fontWeight: "600",
  },
});
