import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import { VOTES_ORIGINS } from './src/lib/votes-host';
import { IBOG_ORIGINS } from './src/lib/ibog/origins';
import { STUDIENET_ORIGINS } from './src/lib/studienet-origins';

// Personal builds do not reserve arbitrary external provider origins.
// Custom external HTTPS providers must be separately reviewed and declared.
const OPTIONAL_HOSTS = ['https://auth.openai.com/*', 'https://api.openai.com/*', 'http://127.0.0.1/*', 'http://localhost/*', ...VOTES_ORIGINS, ...IBOG_ORIGINS, ...STUDIENET_ORIGINS];

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  // The sources zip for Mozilla's review: never captured Lectio pages (personal data) or scratch files.
  zip: { excludeSources: ['fixtures/**', 'fixtures-demo/**', 'fixtures-test/**', 'scripts/tmp-*', '.idea/**', '.claude/**', '.impeccable/**', '.env*', 'server/**', 'safari/**', 'ios/**', 'android/**', 'dist-mobile/**'] },
  vite: () => ({ plugins: [tailwindcss()] }),
  hooks: {
    // The toolbar popup (entrypoints/popup) is attached at runtime by the background
    // (action.setPopup), so it can be turned off and stays off until a school is chosen.
    'build:manifestGenerated': (_wxt, manifest) => {
      delete (manifest as any).action?.default_popup;
      delete (manifest as any).browser_action?.default_popup;
    },
  },
  manifest: ({ browser, manifestVersion }) => ({
    name: 'Lectiomizer Personal',
    incognito: browser === 'firefox' ? 'not_allowed' : 'split',
    description: 'Et nyt, hurtigt Lectio – dit skema, opgaver, beskeder og karakterer samlet ét sted.',
    // declarativeNetRequestWithHostAccess: "Åbn Lectiomizer i stedet for Lectio" (src/lib/takeover.ts).
    // No install warning; it only acts on hosts we already have (lectio.dk).
    permissions: ['storage', 'alarms', 'tabs', 'notifications', 'identity', 'declarativeNetRequestWithHostAccess', ...(browser === 'firefox' ? [] : ['offscreen'])],
    // The redirect's target must be web accessible; only Lectio may open it (MV2 can't limit this).
    web_accessible_resources:
      manifestVersion === 2 ? (['app.html'] as any) : [{ resources: ['app.html'], matches: ['https://www.lectio.dk/*', 'https://lectio.dk/*'] }],
    host_permissions: [
      'https://www.lectio.dk/*',
      'https://lectio.dk/*',
      // Google Calendar sync (only used after the user connects).
      'https://www.googleapis.com/*',
      'https://oauth2.googleapis.com/*',
    ],
    // Asked for when the student turns them on: the Assistent (Sign in with
    // ChatGPT + Responses API, or the host of their own AI provider), the MCP
    // bridge to a local MCP server, the teacher-ratings server (server/) and
    // iBøger (ibog.dk and the publishers' book sites, src/lib/ibog) and the
    // search behind "Relateret på studienet.dk" (src/lib/studienet.ts).
    ...(manifestVersion === 2 ? { optional_permissions: OPTIONAL_HOSTS as any } : { optional_host_permissions: OPTIONAL_HOSTS }),
    action: { default_title: 'Åbn Lectiomizer' },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'lectiomizer-personal@marcusfunt.local',
              strict_min_version: '142.0',

              // websiteContent (the schedule, sent to Google Calendar) is asked for at install:
              // the runtime prompt for it failed in Firefox. The Assistent's (personalCommunications)
              // and teacher ratings' (personallyIdentifyingInfo: the elev-id) are asked on use.
              // technicalAndInteraction is the anonymous install count (src/lib/install-ping.ts);
              // Firefox shows it as a choice in the install dialog.
              data_collection_permissions: { required: ['websiteContent'], optional: ['personalCommunications', 'personallyIdentifyingInfo', 'technicalAndInteraction'] },
            },
          },
        }
      : {}),
  }),
});
