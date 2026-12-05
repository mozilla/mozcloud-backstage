import { fetchOnCall } from './fetchOnCall';

const discoveryApi = {
  getBaseUrl: async () => 'http://backstage/api/proxy',
};

const ok = (body: unknown) =>
  ({
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => body,
  } as never);

const fail = (status: number, statusText = 'Error') =>
  ({ ok: false, status, statusText, json: async () => ({}) } as never);

const serviceBody = (policyId = 'PPOLICY1') => ({
  service: {
    id: 'PSERVICE',
    name: 'Merino',
    html_url: 'https://mozilla.pagerduty.com/service-directory/PSERVICE',
    escalation_policy: { id: policyId, type: 'escalation_policy_reference' },
  },
});

const policyBody = {
  escalation_policy: {
    id: 'PPOLICY1',
    name: 'Merino Escalation',
    html_url: 'https://mozilla.pagerduty.com/escalation_policies/PPOLICY1',
    escalation_rules: [
      {
        id: 'RULE1',
        escalation_delay_in_minutes: 15,
        targets: [
          { id: 'PSCHED1', type: 'schedule_reference', summary: 'Primary' },
        ],
      },
    ],
  },
};

const oncallsBody = (more = false, name = 'Ada', offset = 0) => ({
  oncalls: [
    {
      escalation_level: 1,
      user: {
        id: `PUSER-${name}`,
        summary: name,
        html_url: `https://mozilla.pagerduty.com/users/PUSER-${name}`,
      },
    },
  ],
  // PagerDuty echoes the paging fields back on every list response.
  more,
  offset,
  limit: 100,
});

const fetchApiOf = (...responses: unknown[]) => {
  const fetch = jest.fn();
  responses.forEach(r => fetch.mockResolvedValueOnce(r));
  return { fetchApi: { fetch } as never, fetch };
};

describe('fetchOnCall', () => {
  it('makes three calls and returns the joined levels', async () => {
    const { fetchApi, fetch } = fetchApiOf(
      ok(serviceBody()),
      ok(policyBody),
      ok(oncallsBody()),
    );

    const result = await fetchOnCall({ discoveryApi, fetchApi }, 'PSERVICE');

    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch.mock.calls[0][0]).toBe(
      'http://backstage/api/proxy/pagerduty/api/services/PSERVICE',
    );
    expect(fetch.mock.calls[1][0]).toBe(
      'http://backstage/api/proxy/pagerduty/api/escalation_policies/PPOLICY1',
    );
    expect(fetch.mock.calls[2][0]).toContain(
      'escalation_policy_ids%5B%5D=PPOLICY1',
    );
    expect(result.policy.name).toBe('Merino Escalation');
    expect(result.levels[0].people.map(p => p.name)).toEqual(['Ada']);
    expect(result.truncated).toBeUndefined();
  });

  it('does not request full user objects, which would carry contact details', async () => {
    const { fetchApi, fetch } = fetchApiOf(
      ok(serviceBody()),
      ok(policyBody),
      ok(oncallsBody()),
    );

    await fetchOnCall({ discoveryApi, fetchApi }, 'PSERVICE');

    expect(fetch.mock.calls[2][0]).not.toContain('include');
  });

  it.each([
    ['401 when the token is missing', 401],
    ['403 when the token lacks permission', 403],
    ['404 when the service is unknown', 404],
    ['429 when rate limited', 429],
    ['500 when PagerDuty is unwell', 500],
  ])('throws on %s', async (_label, status) => {
    const { fetchApi } = fetchApiOf(fail(status));

    await expect(
      fetchOnCall({ discoveryApi, fetchApi }, 'PSERVICE'),
    ).rejects.toThrow(String(status));
  });

  it('throws when the service carries no escalation policy', async () => {
    const { fetchApi } = fetchApiOf(ok({ service: { id: 'PSERVICE' } }));

    await expect(
      fetchOnCall({ discoveryApi, fetchApi }, 'PSERVICE'),
    ).rejects.toThrow('no escalation policy');
  });

  it('follows pagination while PagerDuty reports more entries', async () => {
    const { fetchApi, fetch } = fetchApiOf(
      ok(serviceBody()),
      ok(policyBody),
      ok(oncallsBody(true, 'Ada', 0)),
      ok(oncallsBody(false, 'Bea', 1)),
    );

    const result = await fetchOnCall({ discoveryApi, fetchApi }, 'PSERVICE');

    expect(fetch).toHaveBeenCalledTimes(4);
    expect(result.levels[0].people.map(p => p.name)).toEqual(['Ada', 'Bea']);
    expect(result.truncated).toBeUndefined();
    // The second page must ask for the entries after the first, not repeat it.
    expect(fetch.mock.calls[2][0]).toContain('offset=0');
    expect(fetch.mock.calls[3][0]).toContain('offset=1');
  });

  it('does not mark the result truncated when the last allowed page completes it', async () => {
    // Boundary: five pages are allowed, and the fifth says `more: false`.
    const { fetchApi, fetch } = fetchApiOf(
      ok(serviceBody()),
      ok(policyBody),
      ...Array.from({ length: 4 }, (_, i) =>
        ok(oncallsBody(true, `User${i}`, i)),
      ),
      ok(oncallsBody(false, 'Last', 4)),
    );

    const result = await fetchOnCall({ discoveryApi, fetchApi }, 'PSERVICE');

    expect(fetch).toHaveBeenCalledTimes(7);
    expect(result.truncated).toBeUndefined();
    expect(result.levels[0].people).toHaveLength(5);
  });

  it.each([
    ['the escalation policy request', 1],
    ['the on-calls request', 2],
  ])('throws when %s fails, not just the first', async (_label, failAt) => {
    const responses: unknown[] = [ok(serviceBody()), ok(policyBody)];
    responses[failAt] = fail(500);
    const { fetchApi } = fetchApiOf(...responses);

    await expect(
      fetchOnCall({ discoveryApi, fetchApi }, 'PSERVICE'),
    ).rejects.toThrow('500');
  });

  it('stops at the page cap and marks the result truncated', async () => {
    const { fetchApi } = fetchApiOf(
      ok(serviceBody()),
      ok(policyBody),
      ...Array.from({ length: 5 }, (_, i) =>
        ok(oncallsBody(true, `User${i}`, i)),
      ),
    );

    const result = await fetchOnCall({ discoveryApi, fetchApi }, 'PSERVICE');

    expect(result.truncated).toBe(true);
    expect(result.levels[0].people).toHaveLength(5);
  });

  it('passes the abort signal to every request', async () => {
    const { fetchApi, fetch } = fetchApiOf(
      ok(serviceBody()),
      ok(policyBody),
      ok(oncallsBody()),
    );
    const signal = new AbortController().signal;

    await fetchOnCall({ discoveryApi, fetchApi }, 'PSERVICE', signal);

    for (const call of fetch.mock.calls) {
      expect(call[1]).toEqual({ signal });
    }
  });

  it('encodes the service id into the path', async () => {
    const { fetchApi, fetch } = fetchApiOf(
      ok(serviceBody()),
      ok(policyBody),
      ok(oncallsBody()),
    );

    await fetchOnCall({ discoveryApi, fetchApi }, 'P ABC/123');

    expect(fetch.mock.calls[0][0]).toContain('P%20ABC%2F123');
  });
});
