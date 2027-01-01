import { configApiRef, useApi } from '@backstage/core-plugin-api';

import {
  AppRootElementBlueprint,
  createFrontendModule,
} from '@backstage/frontend-plugin-api';

import {
  AlertDisplay,
  IdentityProviders,
  OAuthRequestDialog,
  ProxiedSignInPage,
  SignInPage,
} from '@backstage/core-components';
import { NavContentBlueprint } from '@backstage/plugin-app-react';
import {
  SignInPageBlueprint,
  ThemeBlueprint,
  IconBundleBlueprint,
  TranslationBlueprint,
} from '@backstage/plugin-app-react';
import { UnifiedThemeProvider } from '@backstage/theme';
import LightIcon from '@material-ui/icons/WbSunny';
import DarkIcon from '@material-ui/icons/Brightness2';
import { Sidebar } from '../components/Root';
import {
  scmAuthApi,
  scmIntegrationsApi,
  auth0AuthApiRef,
  auth0Auth,
} from '../apis';
import { mozillaDarkTheme, mozillaLightTheme } from '../theme/mozilla';
import { GitHubIcon, DawgIcon } from '../components/icons';
import {
  catalogReactTenantMessages,
  catalogTenantMessages,
} from '../translations/tenantLabels';

const signInPageExtension = SignInPageBlueprint.make({
  params: {
    loader: async () => props => {
      const configApi = useApi(configApiRef);
      const env = configApi.getOptionalString('auth.environment');
      const providers: IdentityProviders = [];
      if (env === 'dev' || env === 'development') {
        providers.push('guest');
      } else {
        providers.push({
          id: 'auth0',
          title: 'Mozilla Auth0',
          message: 'Signing with Mozilla SSO',
          apiRef: auth0AuthApiRef,
        });
      }

      return <SignInPage {...props} providers={providers} />;
      // return <ProxiedSignInPage {...props} provider="gcpIap" />;
    },
  },
});

const mozcloudIcons = IconBundleBlueprint.make({
  name: 'mozcloud',
  params: {
    icons: {
      github: <GitHubIcon />,
      dawg: <DawgIcon width="1em" height="1em" />,
    },
  },
});

const catalogTenantLabels = TranslationBlueprint.make({
  name: 'catalog-tenant-labels',
  params: { resource: catalogTenantMessages },
});

const catalogReactTenantLabels = TranslationBlueprint.make({
  name: 'catalog-react-tenant-labels',
  params: { resource: catalogReactTenantMessages },
});

const sidebarExtension = NavContentBlueprint.make({
  params: { component: Sidebar },
});

const alertDisplayElement = AppRootElementBlueprint.make({
  name: 'alert-display',
  params: { element: <AlertDisplay /> },
});

const oauthRequestDialogElement = AppRootElementBlueprint.make({
  name: 'oauth-request-dialog',
  params: { element: <OAuthRequestDialog /> },
});

// The Mozilla themes sit beside the stock Backstage `light` / `dark` themes
// (distinct ids, so they no longer replace them) and are picked from
// Settings > Appearance. `themeName` sets `data-theme-name="mozilla"` on
// <body>, which scopes the BUI variables in `theme/mozilla/mozilla.css`.
const mozillaLightThemeExtension = ThemeBlueprint.make({
  name: 'mozilla-light',
  params: {
    theme: {
      id: 'mozilla-light',
      title: 'Mozilla Light',
      variant: 'light',
      icon: <LightIcon />,
      Provider: ({ children }) => (
        <UnifiedThemeProvider
          theme={mozillaLightTheme}
          themeName="mozilla"
          children={children}
        />
      ),
    },
  },
});

const mozillaDarkThemeExtension = ThemeBlueprint.make({
  name: 'mozilla-dark',
  params: {
    theme: {
      id: 'mozilla-dark',
      title: 'Mozilla Dark',
      variant: 'dark',
      icon: <DarkIcon />,
      Provider: ({ children }) => (
        <UnifiedThemeProvider
          theme={mozillaDarkTheme}
          themeName="mozilla"
          children={children}
        />
      ),
    },
  },
});

/**
 * App-wide overrides. Anything that attaches to the `app` plugin's
 * extension points (APIs, sign-in page, sidebar, root elements, themes)
 * goes here. Pure components live under `../components/`.
 */
export const appModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    scmIntegrationsApi,
    scmAuthApi,
    auth0Auth,
    signInPageExtension,
    sidebarExtension,
    alertDisplayElement,
    oauthRequestDialogElement,
    mozillaLightThemeExtension,
    mozillaDarkThemeExtension,
    mozcloudIcons,
    catalogTenantLabels,
    catalogReactTenantLabels,
  ],
});
