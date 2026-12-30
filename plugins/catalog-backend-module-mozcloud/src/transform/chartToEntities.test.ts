import { Entity } from '@backstage/catalog-model';
import { ChartDeploymentsRow } from './schema';
import { ChartEnvironment, chartToEntities } from './chartToEntities';

const LOCATION = 'mozcloud:fake';

/** The service Component's parsed `mozilla.org/deployments`, or undefined. */
const environmentsOf = (entities: Entity[]): ChartEnvironment[] | undefined => {
  const raw = entities[0].metadata.annotations?.['mozilla.org/deployments'];
  return raw === undefined ? undefined : JSON.parse(raw);
};

const baseRow = (
  overrides: Partial<ChartDeploymentsRow> = {},
): ChartDeploymentsRow => ({
  tenant: 'backstage',
  chart_name: 'backstage',
  chart_count: 1,
  function: 'webservices',
  workgroups: ['backstage'],
  deployment_type: 'argocd',
  application_repository: 'mozilla-services/moz-backstage-app',
  release_name: undefined,
  images: [{ name: 'moz-backstage-app', auto_update: true }],
  deployments: [
    { realm: 'prod', environment: 'prod', region: 'us-west1' },
    { realm: 'nonprod', environment: 'stage', region: 'us-west1' },
  ],
  ...overrides,
});

describe('chartToEntities', () => {
  describe('single-chart tenant', () => {
    const entities = chartToEntities(baseRow(), LOCATION);
    const byKind = (kind: string) => entities.filter(e => e.kind === kind);
    const services = byKind('Component').filter(
      c => (c.spec as { type?: string }).type === 'service',
    );

    it('emits only the chart Component, no per-environment Components', () => {
      expect(entities).toHaveLength(1);
    });

    it('names the chart Component after the tenant when chart_count === 1', () => {
      expect(services).toHaveLength(1);
      expect(services[0].metadata.name).toBe('backstage');
    });

    it('attaches the chart Component to the tenant System with workgroup owner', () => {
      expect(services[0].spec).toMatchObject({
        type: 'service',
        lifecycle: 'production',
        system: 'backstage',
        owner: 'group:workgroups/backstage',
      });
    });

    it('annotates the chart Component with chart metadata', () => {
      const ann = services[0].metadata.annotations ?? {};
      expect(ann['mozilla.org/chart-name']).toBe('backstage');
      expect(ann['mozilla.org/deployment-type']).toBe('argocd');
      expect(ann['mozilla.org/auto-update']).toBe('true');
      expect(ann['mozilla.org/image-aliases']).toBe('moz-backstage-app');
      expect(ann['github.com/project-slug']).toBe(
        'mozilla-services/moz-backstage-app',
      );
      expect(ann['backstage.io/source-location']).toBe(
        'url:https://github.com/mozilla-services/moz-backstage-app/',
      );
    });

    it('sets the Grafana selectors from the app_code and component_code tags', () => {
      const ann = services[0].metadata.annotations ?? {};
      expect(ann['grafana/dashboard-selector']).toBe(
        "tags @> 'app_code=backstage' && tags @> 'component_code=backstage'",
      );
      expect(ann['grafana/alert-label-selector']).toBe(
        'app_code=backstage, component_code=backstage',
      );
    });

    it('lists one environment per (realm, environment) in first-seen order', () => {
      expect(environmentsOf(entities)).toEqual([
        {
          realm: 'prod',
          environment: 'prod',
          valuesUrl:
            'https://github.com/mozilla/webservices-infra/blob/main/backstage/k8s/backstage/values-prod.yaml',
          regions: [
            {
              region: 'us-west1',
              argocdUrl:
                'https://webservices.argocd.global.mozgcp.net/applications/argocd-webservices/backstage-prod-us-west1-backstage?view=tree&resource=',
            },
          ],
        },
        {
          realm: 'nonprod',
          environment: 'stage',
          valuesUrl:
            'https://github.com/mozilla/webservices-infra/blob/main/backstage/k8s/backstage/values-stage.yaml',
          regions: [
            {
              region: 'us-west1',
              argocdUrl:
                'https://webservices.argocd.global.mozgcp.net/applications/argocd-webservices/backstage-stage-us-west1-backstage?view=tree&resource=',
            },
          ],
        },
      ]);
    });
  });

  describe('multi-chart tenant naming', () => {
    it('uses chart_name directly even when the tenant has multiple charts', () => {
      const entities = chartToEntities(
        baseRow({
          tenant: 'socorro',
          chart_name: 'antenna',
          chart_count: 2,
          workgroups: ['crash-ingestion'],
          application_repository: 'mozilla-services/antenna',
          release_name: 'antenna',
          images: [{ name: 'antenna', auto_update: true }],
          deployments: [
            { realm: 'prod', environment: 'prod', region: 'us-west1' },
          ],
        }),
        LOCATION,
      );
      const service = entities.find(
        e =>
          e.kind === 'Component' &&
          (e.spec as { type?: string }).type === 'service',
      )!;
      expect(service.metadata.name).toBe('antenna');
      expect(environmentsOf(entities)?.[0].regions[0].argocdUrl).toBe(
        'https://webservices.argocd.global.mozgcp.net/applications/argocd-webservices/socorro-prod-us-west1-antenna?view=tree&resource=',
      );
    });
  });

  describe('region aggregation', () => {
    it('joins multiple regions for the same (realm, environment) into one environment', () => {
      const envs = environmentsOf(
        chartToEntities(
          baseRow({
            deployments: [
              { realm: 'prod', environment: 'prod', region: 'us-west1' },
              { realm: 'prod', environment: 'prod', region: 'us-east1' },
              { realm: 'prod', environment: 'prod', region: 'europe-west1' },
            ],
          }),
          LOCATION,
        ),
      )!;
      expect(envs).toHaveLength(1);
      expect(envs[0].regions.map(r => r.region)).toEqual([
        'us-west1',
        'us-east1',
        'europe-west1',
      ]);
      expect(envs[0].regions[1].argocdUrl).toContain(
        'backstage-prod-us-east1-backstage',
      );
    });

    it('deduplicates repeated region rows for the same (realm, environment)', () => {
      const entities = chartToEntities(
        baseRow({
          deployments: [
            { realm: 'prod', environment: 'prod', region: 'us-west1' },
            { realm: 'prod', environment: 'prod', region: 'us-west1' },
          ],
        }),
        LOCATION,
      );
      const envs = environmentsOf(entities)!;
      expect(envs).toHaveLength(1);
      expect(envs[0].regions.map(r => r.region)).toEqual(['us-west1']);
    });

    it('drops deployment rows missing realm/environment/region', () => {
      const entities = chartToEntities(
        baseRow({
          deployments: [
            { realm: 'prod', environment: 'prod', region: 'us-west1' },
            { realm: undefined, environment: 'prod', region: 'us-west1' },
            { realm: 'prod', environment: undefined, region: 'us-west1' },
            { realm: 'prod', environment: 'prod', region: undefined },
          ],
        }),
        LOCATION,
      );
      expect(environmentsOf(entities)).toHaveLength(1);
    });
  });

  describe('non-argocd deployments', () => {
    it('omits the deployments annotation when deployment_type is gha', () => {
      const entities = chartToEntities(
        baseRow({
          deployment_type: 'gha',
          deployments: [
            { realm: 'prod', environment: 'prod', region: 'us-west1' },
          ],
        }),
        LOCATION,
      );
      expect(environmentsOf(entities)).toBeUndefined();
      // The chart Component is still emitted
      expect(
        entities.filter(e => (e.spec as { type?: string }).type === 'service'),
      ).toHaveLength(1);
    });

    it('omits the deployments annotation when deployment_type is unset', () => {
      const entities = chartToEntities(
        baseRow({
          deployment_type: undefined,
          deployments: [
            { realm: 'prod', environment: 'prod', region: 'us-west1' },
          ],
        }),
        LOCATION,
      );
      expect(environmentsOf(entities)).toBeUndefined();
    });
  });

  describe('images annotations', () => {
    it('reports auto-update=false when no image carries auto_update', () => {
      const entities = chartToEntities(
        baseRow({
          images: [{ name: 'a' }, { name: 'b' }],
        }),
        LOCATION,
      );
      const service = entities.find(
        e => (e.spec as { type?: string }).type === 'service',
      )!;
      expect(service.metadata.annotations?.['mozilla.org/auto-update']).toBe(
        'false',
      );
    });

    it('omits the auto-update annotation when the chart declares no images', () => {
      const entities = chartToEntities(baseRow({ images: [] }), LOCATION);
      const service = entities.find(
        e => (e.spec as { type?: string }).type === 'service',
      )!;
      expect(service.metadata.annotations).not.toHaveProperty(
        'mozilla.org/auto-update',
      );
      expect(service.metadata.annotations).not.toHaveProperty(
        'mozilla.org/image-aliases',
      );
    });

    it('joins image aliases (names) with commas', () => {
      const entities = chartToEntities(
        baseRow({
          images: [{ name: 'api' }, { name: 'worker' }],
        }),
        LOCATION,
      );
      const service = entities.find(
        e => (e.spec as { type?: string }).type === 'service',
      )!;
      expect(service.metadata.annotations?.['mozilla.org/image-aliases']).toBe(
        'api,worker',
      );
    });
  });

  describe('optional fields', () => {
    it('omits github/source-location annotations when application_repository is missing', () => {
      const entities = chartToEntities(
        baseRow({ application_repository: undefined }),
        LOCATION,
      );
      const service = entities.find(
        e => (e.spec as { type?: string }).type === 'service',
      )!;
      const ann = service.metadata.annotations ?? {};
      expect(ann).not.toHaveProperty('github.com/project-slug');
      expect(ann).not.toHaveProperty('backstage.io/source-location');
    });

    it('emits release-name annotation when present', () => {
      const entities = chartToEntities(
        baseRow({ release_name: 'antenna' }),
        LOCATION,
      );
      const service = entities.find(
        e => (e.spec as { type?: string }).type === 'service',
      )!;
      expect(service.metadata.annotations?.['mozilla.org/release-name']).toBe(
        'antenna',
      );
    });

    it('falls back to the default workgroup ref when workgroups is empty', () => {
      const entities = chartToEntities(baseRow({ workgroups: [] }), LOCATION);
      const service = entities.find(
        e => (e.spec as { type?: string }).type === 'service',
      )!;
      expect(service.spec).toMatchObject({ owner: 'group:default/unowned' });
    });
  });

  describe('empty deployments', () => {
    it('omits the deployments annotation for argocd charts with no deployments', () => {
      const entities = chartToEntities(baseRow({ deployments: [] }), LOCATION);
      expect(entities).toHaveLength(1);
      expect((entities[0].spec as { type?: string }).type).toBe('service');
      expect(environmentsOf(entities)).toBeUndefined();
    });
  });

  describe('annotations', () => {
    it('always tags every entity with managed-by-location', () => {
      const entities = chartToEntities(baseRow(), LOCATION);
      for (const e of entities) {
        expect(
          e.metadata.annotations?.['backstage.io/managed-by-location'],
        ).toBe(LOCATION);
        expect(
          e.metadata.annotations?.['backstage.io/managed-by-origin-location'],
        ).toBe(LOCATION);
      }
    });
  });

  describe('entity links', () => {
    const entities = chartToEntities(baseRow(), LOCATION);
    const service = entities.find(
      e => (e.spec as { type?: string }).type === 'service',
    )!;
    const linkUrl = (e: (typeof entities)[number], title: string) =>
      (e.metadata.links ?? []).find(l => l.title === title)?.url;
    const argoLinks = (e: (typeof entities)[number]) =>
      (e.metadata.links ?? []).filter(l =>
        (l.title ?? '').startsWith('ArgoCD:'),
      );

    it('links the service to its Helm chart directory in <function>-infra', () => {
      expect(linkUrl(service, 'Helm chart')).toBe(
        'https://github.com/mozilla/webservices-infra/tree/main/backstage/k8s/backstage',
      );
    });

    it('adds an ArgoCD link per (environment, region) at the service level', () => {
      expect(
        argoLinks(service)
          .map(l => l.title)
          .sort(),
      ).toEqual(['ArgoCD: prod (us-west1)', 'ArgoCD: stage (us-west1)']);
      expect(linkUrl(service, 'ArgoCD: stage (us-west1)')).toBe(
        'https://webservices.argocd.global.mozgcp.net/applications/argocd-webservices/backstage-stage-us-west1-backstage?view=tree&resource=',
      );
    });

    it('emits one ArgoCD service link per region when multi-region', () => {
      const multi = chartToEntities(
        baseRow({
          deployments: [
            { realm: 'prod', environment: 'prod', region: 'us-west1' },
            { realm: 'prod', environment: 'prod', region: 'europe-west1' },
          ],
        }),
        LOCATION,
      ).find(e => (e.spec as { type?: string }).type === 'service')!;
      expect(argoLinks(multi).map(l => l.title)).toEqual([
        'ArgoCD: prod (us-west1)',
        'ArgoCD: prod (europe-west1)',
      ]);
    });

    it('gives non-argocd services only the Helm chart link (no ArgoCD links)', () => {
      const gha = chartToEntities(
        baseRow({ deployment_type: 'gha' }),
        LOCATION,
      ).find(e => (e.spec as { type?: string }).type === 'service')!;
      expect((gha.metadata.links ?? []).map(l => l.title)).toEqual([
        'Helm chart',
      ]);
    });
  });
});
