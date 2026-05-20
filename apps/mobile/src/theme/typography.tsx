import { useFonts } from "expo-font";
import { type ComponentProps, Text as NativeText, StyleSheet } from "react-native";

export const fontFamilies = {
  regular: "IBMPlexSans-Regular",
  medium: "IBMPlexSans-Medium",
  semiBold: "IBMPlexSans-SemiBold",
  bold: "IBMPlexSans-Bold",
} as const;

/**
 * Expo font contract for the mobile app.
 *
 * Place the IBM Plex Sans `.ttf` files at:
 * - apps/mobile/assets/fonts/IBMPlexSans-Regular.ttf
 * - apps/mobile/assets/fonts/IBMPlexSans-Medium.ttf
 * - apps/mobile/assets/fonts/IBMPlexSans-SemiBold.ttf
 * - apps/mobile/assets/fonts/IBMPlexSans-Bold.ttf
 *
 * This keeps mobile typography aligned with the web `next/font/google` setup
 * while avoiding generic platform defaults.
 */
export function usePadosanFonts() {
  return useFonts({
    [fontFamilies.regular]: require("../../assets/fonts/IBMPlexSans-Regular.ttf"),
    [fontFamilies.medium]: require("../../assets/fonts/IBMPlexSans-Medium.ttf"),
    [fontFamilies.semiBold]: require("../../assets/fonts/IBMPlexSans-SemiBold.ttf"),
    [fontFamilies.bold]: require("../../assets/fonts/IBMPlexSans-Bold.ttf"),
  });
}

type PadosanTextProps = ComponentProps<typeof NativeText> & {
  weight?: keyof typeof fontFamilies;
};

/**
 * Base text primitive for React Native.
 *
 * Use this instead of importing `Text` directly so IBM Plex Sans becomes the
 * default voice across screens. Weight is explicit because React Native does not
 * always map `fontWeight` reliably to custom font files on Android.
 */
export function PadosanText({ style, weight = "regular", ...props }: PadosanTextProps) {
  return <NativeText {...props} style={[styles.text, { fontFamily: fontFamilies[weight] }, style]} />;
}

export const typographyStyles = StyleSheet.create({
  body: {
    fontFamily: fontFamilies.regular,
  },
  button: {
    fontFamily: fontFamilies.semiBold,
  },
  heading: {
    fontFamily: fontFamilies.semiBold,
  },
});

const styles = StyleSheet.create({
  text: {
    fontFamily: fontFamilies.regular,
  },
});
