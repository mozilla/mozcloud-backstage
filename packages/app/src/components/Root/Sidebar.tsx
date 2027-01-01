import {
  Sidebar as BackstageSidebar,
  SidebarDivider,
  SidebarGroup,
  SidebarItem,
  SidebarScrollWrapper,
  SidebarSpace,
} from '@backstage/core-components';
import { NavContentComponentProps } from '@backstage/plugin-app-react';
import { SidebarSearchModal } from '@backstage/plugin-search';
import { UserSettingsSignInAvatar } from '@backstage/plugin-user-settings';
import { MyGroupsSidebarItem } from '@backstage/plugin-org';
import { RequirePermission } from '@backstage/plugin-permission-react';
import { devToolsAdministerPermission } from '@backstage/plugin-devtools-common';
import { RiGroupLine, RiMenuLine, RiSearchLine } from '@remixicon/react';
import { SidebarLogo } from './SidebarLogo';

const GroupIcon = () => <RiGroupLine size={20} />;

/**
 * Sidebar modelled on the Backstage demo app
 * (https://github.com/backstage/demo/blob/master/packages/app/src/components/Root/Sidebar.tsx).
 * Nav items and their icons come from each plugin's page extension, so new
 * plugin pages show up under the divider without editing this file.
 */
export const Sidebar = ({ navItems }: NavContentComponentProps) => {
  const nav = navItems.withComponent(item => (
    <SidebarItem icon={() => item.icon} to={item.href} text={item.title} />
  ));

  // Not top-level entries: search uses the modal below; the rest are
  // reached from entity pages or aren't part of the catalog workflow.
  nav.take('page:search');
  nav.take('page:kubernetes');
  nav.take('page:catalog-graph');
  nav.take('page:catalog-import');

  return (
    <BackstageSidebar>
      <SidebarLogo />
      <SidebarGroup label="Search" icon={<RiSearchLine />} to="/search">
        <SidebarSearchModal />
      </SidebarGroup>
      <SidebarDivider />
      <SidebarGroup label="Menu" icon={<RiMenuLine />}>
        {nav.take('page:home')}
        {nav.take('page:catalog')}
        <MyGroupsSidebarItem
          singularTitle="My Group"
          pluralTitle="My Groups"
          icon={GroupIcon}
        />
        {nav.take('page:api-docs')}
        {nav.take('page:scaffolder')}
        <SidebarDivider />
        <SidebarScrollWrapper>
          <RequirePermission
            permission={devToolsAdministerPermission}
            errorPage={<></>}
          >
            {nav.take('page:devtools')}
          </RequirePermission>
          {nav.rest({ sortBy: 'title' })}
        </SidebarScrollWrapper>
      </SidebarGroup>
      <SidebarSpace />
      <SidebarDivider />
      <SidebarGroup
        label="Settings"
        icon={<UserSettingsSignInAvatar />}
        to="/settings"
      >
        {nav.take('page:user-settings')}
      </SidebarGroup>
    </BackstageSidebar>
  );
};
