import { screen } from '@testing-library/react';
import { renderInTestApp } from '@backstage/test-utils';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { Entity } from '@backstage/catalog-model';
import { MozillaMetadataCard } from './MozillaMetadataCard';

const TENANT_URL =
  'https://github.com/mozilla/global-platform-admin/blob/main/tenants/merino.yaml';

const system = (annotations?: Record<string, string>): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'System',
  metadata: { name: 'merino', annotations },
  spec: { owner: 'group:workgroups/merino' },
});

const renderCard = (entity: Entity) =>
  renderInTestApp(
    <EntityProvider entity={entity}>
      <MozillaMetadataCard />
    </EntityProvider>,
  );

it('names the tenant and links to its YAML', async () => {
  await renderCard(
    system({ 'backstage.io/source-location': `url:${TENANT_URL}` }),
  );
  expect(screen.getByText('MozCloud tenant')).toBeInTheDocument();
  expect(screen.getByText('merino').closest('a')).toHaveAttribute(
    'href',
    TENANT_URL,
  );
});

it.each([
  ['no source-location', undefined],
  [
    'a non-url source-location',
    { 'backstage.io/source-location': 'file:/x.yaml' },
  ],
])(
  'shows the tenant name without a link when there is %s',
  async (_case, annotations) => {
    await renderCard(system(annotations));
    expect(screen.getByText('merino').closest('a')).toBeNull();
  },
);

it('lists the tenant row first', async () => {
  await renderCard(system({ 'mozilla.org/function': 'webservices' }));
  const tenant = screen.getByText('MozCloud tenant');
  const fn = screen.getByText('Function');
  expect(
    tenant.compareDocumentPosition(fn) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
