import type { CapacitorConfig } from '@capacitor/cli';

// The phone app (iOS + Android): the same React app as the extension, built by
// vite.mobile.config.ts into dist-mobile and wrapped by the native projects in ios/ and android/.
//
// The personal native build is bundled-only. Run the synthetic web preview separately.
if (process.env.CAP_SERVER_URL) throw new Error('Personal builds cannot load a remote or development server. Unset CAP_SERVER_URL.');

const config: CapacitorConfig = {
  appId: 'dk.lectiomizer.personal',
  appName: 'Lectiomizer Personal',
  webDir: 'dist-mobile',
  plugins: {
    // Lectio is only checked while the app is open (src/mobile/service.ts), so what a check
    // finds must be shown then too. iOS keeps a notification quiet in the app it belongs to
    // unless told otherwise.
    // smallIcon/iconColor: Android's status-bar glyph (android/.../drawable/ic_stat_lectiomizer.xml);
    // without it a notification shows the system's info icon.
    LocalNotifications: { presentationOptions: ['banner', 'list'], smallIcon: 'ic_stat_lectiomizer', iconColor: '#E24A3F' },
    // Android: the shell decides what system back does (NativeChrome setCanGoBack). The App
    // plugin's own always-on handler would keep back from ever leaving the app.
    App: { disableBackButtonHandler: true },
    // Android: the page is laid out edge to edge from the first frame, so the insets don't jump at start.
    SystemBars: { initialViewportFitValueHint: 'cover' },
    // CapacitorHttp and CapacitorCookies stay as they come: the app calls CapacitorHttp itself
    // (src/mobile/http.ts) rather than have fetch patched, and on Android its requests only
    // carry the student's cookies while CapacitorCookies is loaded.
  },
};

export default config;
