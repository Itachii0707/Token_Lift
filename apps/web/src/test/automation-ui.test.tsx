import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutomationPanel } from '@/components/automation-panel';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubFetch(overrides: { webhookSecret?: string } = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('/api/schedules') && init?.method === 'DELETE') {
      return new Response(JSON.stringify({ deleted: true }), { status: 200 });
    }
    if (url.startsWith('/api/schedules')) {
      return new Response(JSON.stringify({ schedules: [] }), { status: 200 });
    }
    if (url.startsWith('/api/webhooks') && init?.method === 'POST') {
      return new Response(
        JSON.stringify({
          webhook: {
            id: 'wh_1',
            url: 'https://93.184.216.34/hook',
            events: ['*'],
            secretPreview: 'whsec_…1234',
            active: true,
            created_at: '2026-01-01T00:00:00.000Z',
          },
          secret: overrides.webhookSecret ?? 'whsec_testsecret1234567890',
        }),
        { status: 201 }
      );
    }
    if (url.startsWith('/api/webhooks')) {
      return new Response(JSON.stringify({ webhooks: [] }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('AutomationPanel', () => {
  it('loads schedules and webhooks and shows empty states', async () => {
    stubFetch();
    render(<AutomationPanel />);
    expect(await screen.findByText(/No schedules yet/)).toBeTruthy();
    expect(await screen.findByText(/No webhooks yet/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create schedule' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create webhook' })).toBeTruthy();
  });

  it('shows the webhook signing secret exactly once after creation', async () => {
    const fetchMock = stubFetch({ webhookSecret: 'whsec_onetime_secret_abc' });
    render(<AutomationPanel />);
    await screen.findByText(/No webhooks yet/);

    fireEvent.change(screen.getByLabelText(/Endpoint URL/), {
      target: { value: 'https://93.184.216.34/hook' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create webhook' }));

    expect(await screen.findByText(/shown once, store it now/)).toBeTruthy();
    expect(screen.getByText('whsec_onetime_secret_abc')).toBeTruthy();
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => String(url).startsWith('/api/webhooks') && init?.method === 'POST'
        )
      ).toBe(true)
    );
  });
});
