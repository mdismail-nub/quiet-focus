import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "dev.mdismail.quietfocus",
  appName: "Focus",
  webDir: "dist/client",
  backgroundColor: "#F7F6F2",
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: "#F7F6F2",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
      splashFullScreen: false,
      splashImmersive: false,
    },
    SystemBars: {
      insetsHandling: "css",
      initialViewportFitValueHint: "cover",
    },
    StatusBar: {
      overlaysWebView: true,
      style: "LIGHT",
      backgroundColor: "#F7F6F2",
    },
    LocalNotifications: {
      smallIcon: "ic_stat_focus",
      iconColor: "#FF8A3D",
    },
  },
};

export default config;
