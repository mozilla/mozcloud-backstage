import { DiscoveryApi, FetchApi } from '@backstage/core-plugin-api';
import {
  EscalationPolicy,
  OnCall,
  OnCallEntry,
  OnCallsResponse,
  PagerDutyService,
  toOnCallLevels,
} from './onCall';

/** Pages of `/oncalls` to follow before giving up and marking the result partial. */
const MAX_PAGES = 5;
const PAGE_SIZE = 100;

/**
 * Reads the current on-call people for a PagerDuty service, through the
 * `/pagerduty/api` proxy endpoint declared in `app-config.yaml`.
 *
 * Three calls, never one per user: the service gives the escalation policy id,
 * the policy gives the levels and their delays, and `/oncalls` gives the people.
 *
 * Any failure is the caller's cue to fall back to the plain service link, so
 * this throws rather than returning a partial result. `fetch` does not reject
 * on HTTP errors, so every response is checked with `response.ok` — 401 (no
 * token), 403, 404 (unknown service), 429 and 5xx all land here.
 */
export async function fetchOnCall(
  deps: { discoveryApi: DiscoveryApi; fetchApi: FetchApi },
  serviceId: string,
  signal?: AbortSignal,
): Promise<OnCall> {
  const { discoveryApi, fetchApi } = deps;
  const base = `${await discoveryApi.getBaseUrl('proxy')}/pagerduty/api`;

  const get = async <T>(path: string): Promise<T> => {
    const response = await fetchApi.fetch(`${base}${path}`, { signal });
    if (!response.ok) {
      throw new Error(
        `PagerDuty request failed: ${response.status} ${response.statusText}`,
      );
    }
    return (await response.json()) as T;
  };

  const { service } = await get<PagerDutyService>(
    `/services/${encodeURIComponent(serviceId)}`,
  );
  const policyId = service?.escalation_policy?.id;
  if (!policyId) {
    throw new Error(`PagerDuty service ${serviceId} has no escalation policy`);
  }

  const { escalation_policy: policy } = await get<EscalationPolicy>(
    `/escalation_policies/${encodeURIComponent(policyId)}`,
  );

  // `limit` guarantees nothing, so follow `more` — but cap it, and say so when
  // the cap is reached rather than silently dropping people.
  const oncalls: OnCallEntry[] = [];
  let offset = 0;
  let truncated = false;
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = new URLSearchParams({
      'escalation_policy_ids[]': policyId,
      limit: String(PAGE_SIZE),
      offset: String(offset),
    });
    const body = await get<OnCallsResponse>(`/oncalls?${query}`);
    oncalls.push(...(body.oncalls ?? []));
    if (!body.more) break;
    offset += body.oncalls?.length ?? PAGE_SIZE;
    if (page === MAX_PAGES - 1) truncated = true;
  }

  return toOnCallLevels(policy, oncalls, truncated);
}
