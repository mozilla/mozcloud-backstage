import { useLayoutEffect } from 'react';
import { act, screen } from '@testing-library/react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import {
  catalogApiRef,
  entityRouteRef,
  EntityProvider,
} from '@backstage/plugin-catalog-react';
import { Entity } from '@backstage/catalog-model';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { IncidentResponseCard } from './IncidentResponseCard';

const system = (annotations?: Record<string, string>): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'System',
  metadata: { name: 'testapp', annotations },
  spec: { owner: 'group:workgroups/testapp' },
});

const group = (annotations?: Record<string, string>): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Group',
  metadata: { name: 'testapp', namespace: 'workgroups', annotations },
  spec: { type: 'workgroup' },
});

const allSystemFields = {
  'mozilla.org/escalation-slack-channel-id': 'C0123456789',
  'pagerduty.com/service-id': 'PABC123',
};

const allGroupFields = {
  'mozilla.org/sponsor': 'sponsor@mozilla.com',
  'mozilla.org/managers': 'a@mozilla.com,b@mozilla.com',
};

// The on-call section fetches through the proxy, so the card now needs these
// two APIs. Unless a test says otherwise the fetch rejects, which is the
// "PagerDuty unreachable" path: the section renders nothing and the card's
// own rows, including the service link, are unaffected.
const discoveryApi = { getBaseUrl: async () => 'http://backstage/api/proxy' };

const cardIn = (
  entity: Entity,
  getEntityByRef: () => Promise<any>,
  fetch: jest.Mock,
) => (
  <TestApiProvider
    apis={[
      [catalogApiRef, { getEntityByRef } as any],
      [discoveryApiRef, discoveryApi as any],
      [fetchApiRef, { fetch } as any],
    ]}
  >
    <EntityProvider entity={entity}>
      <IncidentResponseCard />
    </EntityProvider>
  </TestApiProvider>
);

const renderCard = (
  entity: Entity,
  getEntityByRef: () => Promise<any>,
  fetch: jest.Mock = jest.fn().mockRejectedValue(new Error('unreachable')),
) =>
  renderInTestApp(cardIn(entity, getEntityByRef, fetch), {
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
  });

const href = (text: string) =>
  screen.getByText(text).closest('a')?.getAttribute('href');

it('renders every field when the System and its owner set them', async () => {
  await renderCard(system(allSystemFields), async () => group(allGroupFields));

  expect(await screen.findByText('testapp')).toBeInTheDocument();
  expect(href('testapp')).toBe('/catalog/workgroups/group/testapp');
  expect(href('sponsor@mozilla.com')).toBe('mailto:sponsor@mozilla.com');
  expect(href('a@mozilla.com')).toBe('mailto:a@mozilla.com');
  expect(href('b@mozilla.com')).toBe('mailto:b@mozilla.com');
  expect(href('Open in Slack')).toBe(
    'https://mozilla.slack.com/archives/C0123456789',
  );
  expect(href('Open in PagerDuty')).toBe(
    'https://mozilla.pagerduty.com/service-directory/PABC123',
  );
  expect(screen.queryByText('N/A')).not.toBeInTheDocument();
});

it('shows N/A only for the missing Slack channel when only PagerDuty is set', async () => {
  await renderCard(
    system({ 'pagerduty.com/service-id': 'PABC123' }),
    async () => group(allGroupFields),
  );

  expect(await screen.findByText('Open in PagerDuty')).toBeInTheDocument();
  expect(screen.getAllByText('N/A')).toHaveLength(1);
  expect(screen.queryByText('Open in Slack')).not.toBeInTheDocument();
});

it('shows N/A for every field when nothing is set and the owner is missing', async () => {
  await renderCard(system(), async () => undefined);

  expect(await screen.findAllByText('N/A')).toHaveLength(5);
});

it('shows N/A for managers when the owner has none', async () => {
  await renderCard(system(allSystemFields), async () =>
    group({ 'mozilla.org/sponsor': 'sponsor@mozilla.com' }),
  );

  expect(await screen.findByText('sponsor@mozilla.com')).toBeInTheDocument();
  expect(screen.getAllByText('N/A')).toHaveLength(1);
});

it('keeps the System fields and shows N/A for the owner rows when the lookup fails', async () => {
  await renderCard(system(allSystemFields), async () => {
    throw new Error('catalog unavailable');
  });

  expect(await screen.findAllByText('N/A')).toHaveLength(3);
  expect(screen.getByText('Open in Slack')).toBeInTheDocument();
  expect(screen.getByText('Open in PagerDuty')).toBeInTheDocument();
});

describe('on-call section', () => {
  const ok = (body: unknown) =>
    ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => body,
    } as any);

  const onCallResponses = () =>
    jest
      .fn()
      .mockResolvedValueOnce(
        ok({
          service: {
            id: 'PABC123',
            escalation_policy: {
              id: 'PPOLICY1',
              type: 'escalation_policy_reference',
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        ok({
          escalation_policy: {
            id: 'PPOLICY1',
            name: 'MozCloud Engineering Escalation',
            html_url:
              'https://mozilla.pagerduty.com/escalation_policies/PPOLICY1',
            escalation_rules: [
              {
                id: 'R1',
                escalation_delay_in_minutes: 15,
                targets: [
                  { id: 'S1', type: 'schedule_reference', summary: 'Primary' },
                ],
              },
              {
                id: 'R2',
                escalation_delay_in_minutes: 20,
                targets: [
                  { id: 'S2', type: 'schedule_reference', summary: 'Manager' },
                ],
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        ok({
          oncalls: [
            {
              escalation_level: 1,
              user: {
                id: 'PU1',
                summary: 'Ada Lovelace',
                html_url: 'https://mozilla.pagerduty.com/users/PU1',
              },
            },
          ],
          more: false,
        }),
      );

  it('shows the person on call per level, linked to their PagerDuty profile', async () => {
    await renderCard(
      system(allSystemFields),
      async () => group(allGroupFields),
      onCallResponses(),
    );

    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(href('Ada Lovelace')).toBe(
      'https://mozilla.pagerduty.com/users/PU1',
    );
    expect(screen.getByText(/Level 1 — Primary/)).toBeInTheDocument();
    expect(screen.getByText(/escalates after 15m/)).toBeInTheDocument();
  });

  it('says so for a level with nobody on call, rather than N/A', async () => {
    await renderCard(
      system(allSystemFields),
      async () => group(allGroupFields),
      onCallResponses(),
    );

    expect(await screen.findByText('No one on call')).toBeInTheDocument();
    expect(screen.getByText(/Level 2 — Manager/)).toBeInTheDocument();
  });

  it.each([
    ['no token', 401],
    ['an unknown service', 404],
    ['a rate limit', 429],
    ['an upstream failure', 503],
  ])('falls back to the service link on %s', async (_label, status) => {
    const fetch = jest.fn().mockResolvedValue({
      ok: false,
      status,
      statusText: 'Error',
      json: async () => ({}),
    } as any);

    await renderCard(
      system(allSystemFields),
      async () => group(allGroupFields),
      fetch,
    );

    expect(await screen.findByText('Open in PagerDuty')).toBeInTheDocument();
    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument();
    expect(screen.queryByText('No one on call')).not.toBeInTheDocument();
  });

  it('does not fetch at all when the System has no PagerDuty service', async () => {
    const fetch = jest.fn();

    await renderCard(
      system({ 'mozilla.org/escalation-slack-channel-id': 'C0123456789' }),
      async () => group(allGroupFields),
      fetch,
    );

    expect(await screen.findByText('Open in Slack')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('leaves the other rows readable while PagerDuty is still answering', async () => {
    // A fetch that never settles stands in for a slow PagerDuty.
    const fetch = jest.fn().mockReturnValue(new Promise(() => {}));

    await renderCard(
      system(allSystemFields),
      async () => group(allGroupFields),
      fetch,
    );

    expect(await screen.findByText('sponsor@mozilla.com')).toBeInTheDocument();
    expect(screen.getByText('Open in Slack')).toBeInTheDocument();
    expect(screen.getByText('Open in PagerDuty')).toBeInTheDocument();
  });

  it('starts the PagerDuty request without waiting for the owner lookup', async () => {
    // A catalog lookup that never settles must not hold up PagerDuty: the two
    // are independent, and gating one behind the other delays the fallback.
    const fetch = onCallResponses();

    await renderCard(
      system(allSystemFields),
      () => new Promise(() => {}),
      fetch,
    );

    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
  });

  it('never shows the previous service on-call after the service id changes', async () => {
    const fetch = onCallResponses();
    const { rerender } = await renderCard(
      system(allSystemFields),
      async () => group(allGroupFields),
      fetch,
    );
    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();

    // A second System whose PagerDuty call never settles. Ada belongs to the
    // first service and must disappear on the very first render after the
    // switch, not one render later.
    const pending = jest.fn().mockReturnValue(new Promise(() => {}));
    rerender(
      cardIn(
        system({ ...allSystemFields, 'pagerduty.com/service-id': 'POTHER' }),
        async () => group(allGroupFields),
        pending,
      ),
    );

    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument();
  });
});

describe('owner lookup across entities', () => {
  // useAsync keeps its previous value for the first commit after its deps
  // change, and React commits that render, so the previous System's owner
  // rows can be painted on the next System's card. A plain rerender
  // assertion cannot catch it: testing-library wraps rerender in act(),
  // which flushes the effect first. This probe uses useLayoutEffect, which
  // React runs after the DOM commit but before passive effects.
  // Every System field is set, so the only N/A rows these tests can produce
  // are the owner-derived ones.
  const systemOwnedBy = (name: string): Entity => ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'System',
    metadata: { name: `system-${name}`, annotations: allSystemFields },
    spec: { owner: `group:workgroups/${name}` },
  });

  const groupNamed = (name: string): Entity => ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Group',
    metadata: {
      name,
      namespace: 'workgroups',
      annotations: {
        'mozilla.org/sponsor': `${name}@mozilla.com`,
        'mozilla.org/managers': `manager-${name}@mozilla.com`,
      },
    },
    spec: { type: 'workgroup' },
  });

  // A fresh recorder per test: `painted` ends up holding exactly the frames a
  // browser could have shown between the two entities.
  const probe = () => {
    const painted: string[] = [];
    const Probe = () => {
      useLayoutEffect(() => {
        painted.push(document.body.textContent ?? '');
      });
      return null;
    };
    return { painted, Probe };
  };

  const treeWith =
    (getEntityByRef: (ref: string) => Promise<Entity>, Probe: () => null) =>
    (entity: Entity) =>
      (
        <TestApiProvider
          apis={[
            [catalogApiRef, { getEntityByRef } as any],
            [discoveryApiRef, discoveryApi as any],
            [
              fetchApiRef,
              {
                fetch: jest.fn().mockRejectedValue(new Error('unreachable')),
              } as any,
            ],
          ]}
        >
          <EntityProvider entity={entity}>
            <IncidentResponseCard />
          </EntityProvider>
          <Probe />
        </TestApiProvider>
      );

  it('never paints the previous owner, not even for one commit', async () => {
    const { painted, Probe } = probe();
    const tree = treeWith(async ref => groupNamed(ref.split('/')[1]), Probe);

    const { rerender } = await renderInTestApp(tree(systemOwnedBy('alpha')), {
      mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    });
    expect(await screen.findByText('alpha@mozilla.com')).toBeInTheDocument();

    const before = painted.length;
    await act(async () => {
      rerender(tree(systemOwnedBy('beta')));
    });

    const afterSwitch = painted.slice(before);
    expect(afterSwitch.length).toBeGreaterThan(0);
    expect(
      afterSwitch.filter(text => text.includes('alpha@mozilla.com')),
    ).toEqual([]);
    expect(await screen.findByText('beta@mozilla.com')).toBeInTheDocument();
  });

  it('never settles the owner rows on the previous lookup failure', async () => {
    const { painted, Probe } = probe();
    const tree = treeWith(async ref => {
      const name = ref.split('/')[1];
      if (name === 'alpha') throw new Error('catalog unavailable');
      return groupNamed(name);
    }, Probe);

    const { rerender } = await renderInTestApp(tree(systemOwnedBy('alpha')), {
      mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    });
    // alpha's lookup failed, so its three owner rows settled to N/A.
    expect(await screen.findAllByText('N/A')).toHaveLength(3);

    const before = painted.length;
    await act(async () => {
      rerender(tree(systemOwnedBy('beta')));
    });

    // `useAsync` holds a rejection in `error`, which carries no ref of its own.
    // Left untagged, alpha's failure reads as beta's answer and settles beta's
    // owner rows to N/A for that first commit, before the effect clears it.
    const afterSwitch = painted.slice(before);
    expect(afterSwitch.length).toBeGreaterThan(0);
    expect(afterSwitch.filter(text => text.includes('N/A'))).toEqual([]);
    expect(await screen.findByText('beta@mozilla.com')).toBeInTheDocument();
  });
});
