import { useLayoutEffect } from 'react';
import { act, screen } from '@testing-library/react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { OnCallSection } from './OnCallSection';

const discoveryApi = { getBaseUrl: async () => 'http://backstage/api/proxy' };

const render = (fetch: jest.Mock, serviceId = 'PABC123') =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [discoveryApiRef, discoveryApi as any],
        [fetchApiRef, { fetch } as any],
      ]}
    >
      <OnCallSection serviceId={serviceId} />
    </TestApiProvider>,
  );

describe('OnCallSection', () => {
  it('aborts the in-flight request when it unmounts', async () => {
    const signals: AbortSignal[] = [];
    const fetch = jest.fn((_url: string, init: { signal: AbortSignal }) => {
      signals.push(init.signal);
      return new Promise(() => {});
    });

    const { unmount } = await render(fetch as never);
    expect(signals).toHaveLength(1);
    expect(signals[0].aborted).toBe(false);

    unmount();

    expect(signals[0].aborted).toBe(true);
  });

  it('aborts the request for the previous service when the id changes', async () => {
    const signals: AbortSignal[] = [];
    const fetch = jest.fn((_url: string, init: { signal: AbortSignal }) => {
      signals.push(init.signal);
      return new Promise(() => {});
    });

    const { rerender } = await render(fetch as never);
    await act(async () => {
      rerender(
        <TestApiProvider
          apis={[
            [discoveryApiRef, discoveryApi as any],
            [fetchApiRef, { fetch } as any],
          ]}
        >
          <OnCallSection serviceId="POTHER" />
        </TestApiProvider>,
      );
      // fetchOnCall awaits getBaseUrl before it calls fetch, so the second
      // request only appears once microtasks have run.
    });

    expect(signals[0].aborted).toBe(true);
    expect(signals).toHaveLength(2);
    expect(signals[1].aborted).toBe(false);
  });

  it('gives up after the timeout and renders nothing, leaving the card link as the fallback', async () => {
    jest.useFakeTimers();
    try {
      // A fetch that honours the signal, as the real one does.
      const fetch = jest.fn(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () =>
              reject(new Error('aborted')),
            );
          }),
      );

      const { container } = await render(fetch as never);
      // `Progress` renders a bar with no text, so compare markup, not text.
      expect(container.innerHTML).not.toBe('');
      expect(fetch).toHaveBeenCalled();

      await act(async () => {
        jest.advanceTimersByTime(5000);
      });

      // The request was aborted and the section rendered nothing, leaving the
      // card's "Open in PagerDuty" link as the only PagerDuty content.
      expect(container.innerHTML).toBe('');
    } finally {
      jest.useRealTimers();
    }
  });

  it('never paints the previous service on-call, not even for one commit', async () => {
    // A plain rerender assertion cannot see this: testing-library wraps it in
    // act(), which flushes the effect that resets state, so the stale frame is
    // gone before the assertion runs. This probe uses useLayoutEffect, which
    // React runs after commit but before passive effects — exactly the window
    // in which a browser could paint the previous System's on-call rows.
    const painted: string[] = [];
    const Probe = ({ read }: { read: () => string }) => {
      useLayoutEffect(() => {
        painted.push(read());
      });
      return null;
    };

    const ok = (body: unknown) =>
      ({ ok: true, status: 200, json: async () => body } as never);
    const resolved = jest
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
            name: 'Policy',
            html_url: 'https://mozilla.pagerduty.com/escalation_policies/P1',
            escalation_rules: [
              {
                id: 'R1',
                escalation_delay_in_minutes: 15,
                targets: [
                  { id: 'S1', type: 'schedule_reference', summary: 'Primary' },
                ],
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        ok({
          oncalls: [
            { escalation_level: 1, user: { id: 'PU1', summary: 'Ada' } },
          ],
          more: false,
        }),
      );

    const tree = (serviceId: string, fetch: jest.Mock) => (
      <TestApiProvider
        apis={[
          [discoveryApiRef, discoveryApi as any],
          [fetchApiRef, { fetch } as any],
        ]}
      >
        <OnCallSection serviceId={serviceId} />
        <Probe read={() => document.body.textContent ?? ''} />
      </TestApiProvider>
    );

    const { rerender } = await renderInTestApp(tree('PABC123', resolved));
    expect(await screen.findByText('Ada')).toBeInTheDocument();

    const before = painted.length;
    const pending = jest.fn().mockReturnValue(new Promise(() => {}));
    await act(async () => {
      rerender(tree('POTHER', pending));
    });

    const afterSwitch = painted.slice(before);
    expect(afterSwitch.length).toBeGreaterThan(0);
    expect(afterSwitch.filter(text => text.includes('Ada'))).toEqual([]);
  });

  it('renders nothing when the policy has no escalation rules', async () => {
    const ok = (body: unknown) =>
      ({ ok: true, status: 200, json: async () => body } as never);
    const fetch = jest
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
            name: 'Empty',
            html_url: 'https://mozilla.pagerduty.com/escalation_policies/P1',
            escalation_rules: [],
          },
        }),
      )
      .mockResolvedValueOnce(ok({ oncalls: [], more: false }));

    const { container } = await render(fetch);

    expect(container.textContent).toBe('');
  });
});
