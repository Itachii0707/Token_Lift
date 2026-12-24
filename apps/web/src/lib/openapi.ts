import { WEBHOOK_EVENTS } from './automation-store';

const jsonResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: { type: 'object' } } },
});

const errorResponse = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: { type: 'object', properties: { error: { type: 'string' } }, required: ['error'] },
    },
  },
});

const idParam = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string' },
};

/**
 * Machine-readable OpenAPI 3.1 contract for TokenLift's REST surface.
 * Auth is the same session used by the web app (workspace cookie in open-source mode,
 * Supabase session in hosted mode); cron endpoints use CRON_SECRET.
 */
export function getOpenApiDocument() {
  const base = { type: 'object' as const };
  return {
    openapi: '3.1.0',
    info: {
      title: 'TokenLift API',
      version: '1.0.0',
      description:
        'Extract observed design tokens, WCAG audits, motion, and developer artifacts from live websites. All scraped data stays local unless an explicit LLM backend is configured.',
    },
    servers: [{ url: '/' }],
    security: [{ workspaceSession: [] }, { supabaseSession: [] }],
    tags: [
      { name: 'Extractions' },
      { name: 'Exports' },
      { name: 'Automation' },
      { name: 'Operations' },
    ],
    paths: {
      '/api/extractions': {
        get: {
          tags: ['Extractions'],
          summary: 'List extractions for the active workspace',
          parameters: [
            { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 } },
            { name: 'cursor', in: 'query', schema: { type: 'string' } },
          ],
          responses: {
            200: {
              description: 'Paginated extraction list',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      extractions: { type: 'array', items: { $ref: '#/components/schemas/ExtractionSummary' } },
                      total: { type: 'integer' },
                      nextCursor: { type: ['string', 'null'] },
                    },
                    required: ['extractions'],
                  },
                },
              },
            },
          },
        },
        post: {
          tags: ['Extractions'],
          summary: 'Start a live, batch, or manual-HTML extraction',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    url: { type: 'string', format: 'uri' },
                    urls: { type: 'array', items: { type: 'string', format: 'uri' }, maxItems: 4 },
                    viewports: { type: 'array', items: { type: 'string', enum: ['desktop', 'mobile'] } },
                    maxPages: { type: 'integer', minimum: 1, maximum: 10, default: 4 },
                    force: { type: 'boolean', default: false },
                    safeMode: { type: 'boolean', default: false },
                    mode: { type: 'string', enum: ['live', 'manual'], default: 'live' },
                    html: { type: 'string' },
                    css: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            201: jsonResponse('Extraction queued'),
            400: errorResponse('Invalid or blocked URL'),
            429: errorResponse('Hourly quota exceeded'),
          },
        },
      },
      '/api/extractions/{id}': {
        get: {
          tags: ['Extractions'],
          summary: 'Fetch a single extraction (owner or public-done)',
          parameters: [idParam],
          responses: {
            200: jsonResponse('Extraction record'),
            404: errorResponse('Not found or unauthorized'),
          },
        },
        delete: {
          tags: ['Extractions'],
          summary: 'Delete an owned extraction',
          parameters: [idParam],
          responses: {
            200: jsonResponse('Deleted'),
            403: errorResponse('Unauthorized'),
            404: errorResponse('Not found'),
          },
        },
      },
      '/api/extractions/{id}/rescan': {
        post: {
          tags: ['Extractions'],
          summary: 'Re-scan an extraction and append a drift/version summary',
          parameters: [idParam],
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    maxPages: { type: 'integer', minimum: 1, maximum: 10, default: 4 },
                    safeMode: { type: 'boolean', default: false },
                  },
                },
              },
            },
          },
          responses: {
            202: jsonResponse('Re-scan started'),
            403: errorResponse('Unauthorized'),
            429: errorResponse('Rate limited (12/hour)'),
          },
        },
      },
      '/api/extractions/{id}/share': {
        patch: {
          tags: ['Extractions'],
          summary: 'Toggle public read-only sharing',
          parameters: [idParam],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { isPublic: { type: 'boolean' } },
                  required: ['isPublic'],
                },
              },
            },
          },
          responses: { 200: jsonResponse('Updated'), 429: errorResponse('Rate limited (30/hour)') },
        },
      },
      '/api/extractions/{id}/events': {
        get: {
          tags: ['Extractions'],
          summary: 'Server-Sent Events progress stream (with polling fallback)',
          parameters: [idParam],
          responses: { 200: { description: 'text/event-stream' } },
        },
      },
      '/api/extractions/{id}/versions': {
        get: {
          tags: ['Extractions'],
          summary: 'List version snapshots',
          parameters: [idParam],
          responses: { 200: jsonResponse('Versions') },
        },
        post: {
          tags: ['Extractions'],
          summary: 'Create a named version snapshot',
          parameters: [idParam],
          responses: { 201: jsonResponse('Version created') },
        },
      },
      '/api/extractions/{id}/bundle': {
        get: {
          tags: ['Exports'],
          summary: 'Download the complete website design-system bundle (.zip)',
          parameters: [idParam],
          responses: { 200: { description: 'application/zip' } },
        },
      },
      '/api/figma-plugin': {
        get: {
          tags: ['Exports'],
          summary: 'Download the Figma importer plugin (.zip)',
          responses: { 200: { description: 'application/zip' } },
        },
      },
      '/api/schedules': {
        get: {
          tags: ['Automation'],
          summary: 'List re-scan schedules for the workspace',
          responses: { 200: jsonResponse('Schedules'), 401: errorResponse('Workspace session required') },
        },
        post: {
          tags: ['Automation'],
          summary: 'Schedule recurring re-scans for an owned local extraction',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    extractionId: { type: 'string' },
                    intervalMinutes: { type: 'integer', minimum: 1, maximum: 43200 },
                    maxPages: { type: 'integer', minimum: 1, maximum: 10 },
                  },
                  required: ['extractionId', 'intervalMinutes'],
                },
              },
            },
          },
          responses: {
            201: jsonResponse('Schedule created'),
            400: errorResponse('Invalid input'),
            401: errorResponse('Unauthorized'),
            403: errorResponse('Preset is immutable'),
            404: errorResponse('Extraction not found'),
            429: errorResponse('Rate limited (30/hour)'),
          },
        },
      },
      '/api/schedules/{id}': {
        delete: {
          tags: ['Automation'],
          summary: 'Delete a schedule',
          parameters: [idParam],
          responses: { 200: jsonResponse('Deleted'), 404: errorResponse('Not found') },
        },
      },
      '/api/webhooks': {
        get: {
          tags: ['Automation'],
          summary: 'List webhooks (secrets masked) with recent deliveries',
          responses: { 200: jsonResponse('Webhooks'), 401: errorResponse('Unauthorized') },
        },
        post: {
          tags: ['Automation'],
          summary: 'Register a signed webhook endpoint (SSRF-protected)',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    url: { type: 'string', format: 'uri' },
                    events: {
                      type: 'array',
                      items: { type: 'string', enum: [...WEBHOOK_EVENTS, '*'] },
                    },
                  },
                  required: ['url'],
                },
              },
            },
          },
          responses: {
            201: jsonResponse('Webhook created (signing secret returned once)'),
            400: errorResponse('Invalid or blocked destination'),
            429: errorResponse('Rate limited (20/hour)'),
          },
        },
      },
      '/api/webhooks/{id}': {
        delete: {
          tags: ['Automation'],
          summary: 'Delete a webhook',
          parameters: [idParam],
          responses: { 200: jsonResponse('Deleted'), 404: errorResponse('Not found') },
        },
      },
      '/api/cron/rescan': {
        post: {
          tags: ['Operations'],
          summary: 'Run due re-scan schedules (requires CRON_SECRET)',
          security: [{ cronSecret: [] }],
          responses: {
            200: jsonResponse('Schedules processed'),
            401: errorResponse('Unauthorized'),
            503: errorResponse('CRON_SECRET not configured'),
          },
        },
      },
      '/api/cron/cleanup': {
        post: {
          tags: ['Operations'],
          summary: 'Expire old screenshots and webhook deliveries (requires CRON_SECRET)',
          security: [{ cronSecret: [] }],
          responses: {
            200: jsonResponse('Cleanup summary'),
            401: errorResponse('Unauthorized'),
            503: errorResponse('CRON_SECRET not configured'),
          },
        },
      },
      '/api/health': {
        get: {
          tags: ['Operations'],
          summary: 'Liveness and subsystem health snapshot',
          security: [],
          responses: {
            200: {
              description: 'Health snapshot',
              content: { 'application/json': { schema: base } },
            },
          },
        },
      },
      '/api/ready': {
        get: {
          tags: ['Operations'],
          summary: 'Readiness probe (503 until storage is ready)',
          security: [],
          responses: { 200: jsonResponse('Ready'), 503: errorResponse('Not ready') },
        },
      },
    },
    components: {
      securitySchemes: {
        workspaceSession: { type: 'apiKey', in: 'cookie', name: 'tokenlift_workspace_id' },
        supabaseSession: { type: 'apiKey', in: 'cookie', name: 'sb-access-token' },
        cronSecret: { type: 'http', scheme: 'bearer' },
      },
      schemas: {
        ExtractionSummary: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            url: { type: 'string' },
            title: { type: ['string', 'null'] },
            status: { type: 'string', enum: ['queued', 'running', 'done', 'failed'] },
            step: { type: 'string' },
            progress: { type: 'integer' },
            pages_scanned: { type: 'integer' },
            is_public: { type: 'boolean' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
          },
          required: ['id', 'url', 'status'],
        },
      },
    },
  };
}
