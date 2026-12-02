import { http, HttpResponse } from 'msw';
import {
  mockAiAdminConfig,
  mockAiModelList,
  mockAiModels,
  mockAiProbeResultPassed,
  mockAiPublicConfigDisabled,
  mockAiResponse,
  mockAiImageRun,
  mockAiSpeechRunOutput,
  mockAiTranscriptionRunOutput,
  mockMediaRun,
  mockAiRun,
  mockAiStreamEvents,
  mockAiEmbeddingsFor,
  mockSignedUrl,
  mockStorageObject,
  MOCK_IMAGE_RUN_PREFIX,
  mockAiUsageReport,
  mockUsableAiModels,
  mockUserAiKeys,
  toSseBody,
} from './fixtures/ai';
import { mockMonthlyUsage, mockRunUsage } from './fixtures/trainingUsage';
import {
  mockTelemetryAdminConfig,
  mockTelemetryConnectionAutomaticStored,
  mockTelemetryConnectionCustomStored,
  mockTelemetryConnectionEnvironment,
  mockTelemetryConnectionStored,
  mockTelemetryConnectionTestResult,
  mockTelemetryPublicConfigDisabled,
  mockTelemetryQueryResult,
  mockTelemetrySchema,
  mockTelemetryStackRunning,
  mockTelemetryStatus,
} from './fixtures/telemetry';
import { mockHealthProfileEmpty } from './fixtures/health';
import { mockHealthDocumentList } from './fixtures/healthDocuments';
import { mockAndroidAppConfig, mockAndroidTestNotificationSent } from './fixtures/healthSync';
import { mockLatestEmpty, mockMeasurement, mockMetricCatalog } from './fixtures/measurements';
import { mockDocumentDownload } from './fixtures/biomarkers';
import { mockTodayCheckInEmpty } from './fixtures/checkIns';
import { mockHealthExport, mockHealthExportDownloadUrl, mockReadyHealthExport } from './fixtures/healthExports';
import { mockTrainingModelsView, mockTrainingRunEstimate } from './fixtures/trainingAgents';
import { mockHealthSummaryView } from './fixtures/healthSummary';
import { mockAiFeaturesView } from './fixtures/aiFeatures';
import {
  coachSseBody,
  mockCoachAudioPending,
  mockCoachAudioReady,
  mockCoachChatFrames,
  mockCoachPersonas,
  mockCoachSettingsView,
  mockCoachState,
  mockEmptyCoachStats,
  mockSystemCoachSettings,
} from './fixtures/coach';
import { mockMemory, mockMemoryListView } from './fixtures/memories';
import type {
  AiAdminConfig,
  AiAdminConfigInput,
  AiAdminConfigWithWarnings,
  AiModel,
  AiModelUpdateInput,
  AiUsageGroupBy,
} from '../../services/ai';

// Use wildcard pattern to match relative URLs
const API_BASE = '*/api';

// Mock data
const mockUser = {
  id: 'test-user-id',
  email: 'test@example.com',
  displayName: 'Test User',
  profileImageUrl: null,
  roles: [{ name: 'viewer' }],
  permissions: ['user_settings:read', 'user_settings:write'],
  isActive: true,
  createdAt: new Date().toISOString(),
};

const mockUserSettings = {
  theme: 'system',
  profile: {
    displayName: null,
    imageSource: 'provider',
    imageObjectId: null,
  },
  updatedAt: new Date().toISOString(),
  version: 1,
};

const mockSystemSettings = {
  notifications: {
    browserEnabled: true,
    disabledEvents: [],
  },
  // User memory policy (#325): the API's defaults.
  memory: {
    enabled: true,
    autoExtract: true,
    maxPerUser: 200,
    extractDailyCapPerUser: 20,
    purgeAfterDays: 30,
  },
  updatedAt: new Date().toISOString(),
  updatedBy: null,
  version: 1,
};

const mockProviders = [
  { name: 'google', authUrl: '/api/auth/google' },
];

export const handlers = [
  // Auth endpoints
  http.get(`${API_BASE}/auth/providers`, () => {
    // Real API returns { providers: [...] } which gets unwrapped by api.ts
    return HttpResponse.json({ providers: mockProviders });
  }),

  http.get(`${API_BASE}/auth/me`, () => {
    return HttpResponse.json({ data: mockUser });
  }),

  http.post(`${API_BASE}/auth/logout`, () => {
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(`${API_BASE}/auth/refresh`, () => {
    return HttpResponse.json({
      accessToken: 'new-mock-token',
      expiresIn: 900,
    });
  }),

  // User settings endpoints
  // Health profile (#47, E2.1): a user with no row, and a PUT that echoes the
  // body back as the saved row with the next version.
  http.get(`${API_BASE}/health-profile`, () => {
    return HttpResponse.json({ data: mockHealthProfileEmpty });
  }),

  http.put(`${API_BASE}/health-profile`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    const ifMatch = request.headers.get('If-Match');
    const version = (ifMatch === null ? 0 : Number(ifMatch)) + 1;
    return HttpResponse.json({
      data: { ...body, version, updatedAt: new Date().toISOString() },
    });
  }),

  // Health documents (#190, H6): a user with no documents.
  http.get(`${API_BASE}/health/documents`, () => {
    return HttpResponse.json({ data: mockHealthDocumentList([]) });
  }),

  // Health sync (#283, epic #276): no paired phone, and an Android app trust
  // config with one reported (untrusted) app. Tests override per case.
  http.get(`${API_BASE}/health-sync/devices`, () => {
    return HttpResponse.json({ data: [] });
  }),

  http.get(`${API_BASE}/admin/android-app`, () => {
    return HttpResponse.json({ data: mockAndroidAppConfig });
  }),

  // APK releases (#287): none published yet.
  http.get(`${API_BASE}/android-app/releases/latest`, () => {
    return HttpResponse.json({ message: 'No Android app release is published', code: 'NO_RELEASE' }, { status: 404 });
  }),

  http.get(`${API_BASE}/admin/android-app/releases`, () => {
    return HttpResponse.json({ data: [] });
  }),

  // Android app test notification (#312): one subscription, delivered.
  http.post(`${API_BASE}/admin/android-app/test-notification`, () => {
    return HttpResponse.json({ data: mockAndroidTestNotificationSent });
  }),

  // Sleep (#283 scope update): no nights recorded.
  http.get(`${API_BASE}/sleep`, () => {
    return HttpResponse.json({ data: [] });
  }),

  // Measurements (#53, E2.3): the catalog, a user with nothing logged, and a
  // POST that echoes each reading back with the value as sent (no unit
  // conversion; a test that cares about canonical values overrides it).
  http.get(`${API_BASE}/measurements/metrics`, () => {
    return HttpResponse.json({ data: mockMetricCatalog });
  }),

  http.get(`${API_BASE}/measurements/latest`, () => {
    return HttpResponse.json({ data: { items: mockLatestEmpty } });
  }),

  // History and trends (#60, E2.5): nothing logged yet (an empty first page,
  // an empty series), a PATCH that echoes the changes as revision 2, and a
  // 204 DELETE. Tests that need data override these with `server.use`.
  http.get(`${API_BASE}/measurements/series`, ({ request }) => {
    const metricKey = new URL(request.url).searchParams.get('metricKey') ?? 'weight';
    const unit = mockMetricCatalog.metrics.find((m) => m.key === metricKey)?.canonicalUnit ?? 'kg';
    return HttpResponse.json({ data: { metricKey, unit, points: [], truncated: false } });
  }),

  http.get(`${API_BASE}/measurements`, ({ request }) => {
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? '1');
    const pageSize = Number(url.searchParams.get('pageSize') ?? '20');
    return HttpResponse.json({ data: { items: [], total: 0, page, pageSize, totalPages: 0 } });
  }),

  // Blood-work history (H5, #189): no lab results yet, no revisions, and the
  // documents API's (H6, #190) short-lived download link. Tests that need
  // data override these with `server.use`.
  http.get(`${API_BASE}/health/biomarkers/summary`, () => {
    return HttpResponse.json({ data: { items: [] } });
  }),

  http.get(`${API_BASE}/measurements/:id/revisions`, () => {
    return HttpResponse.json({ data: { items: [] } });
  }),

  http.get(`${API_BASE}/health/documents/:id/download`, () => {
    return HttpResponse.json({ data: mockDocumentDownload });
  }),

  http.patch(`${API_BASE}/measurements/entries/:entryId`, async ({ request, params }) => {
    const body = (await request.json()) as {
      notes?: string | null;
      measuredAt?: string;
      readings?: Array<{ metricKey: string; value: number; method?: string }>;
    };
    const entryId = String(params.entryId);
    return HttpResponse.json({
      data: {
        entryId,
        items: (body.readings ?? []).map((reading) =>
          mockMeasurement(reading.metricKey, reading.value, {
            entryId,
            method: reading.method ?? 'unspecified',
            notes: body.notes ?? null,
            revision: 2,
            edited: true,
            ...(body.measuredAt ? { measuredAt: body.measuredAt } : {}),
          }),
        ),
      },
    });
  }),

  http.delete(`${API_BASE}/measurements/entries/:entryId`, () => {
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(`${API_BASE}/measurements`, async ({ request }) => {
    const body = (await request.json()) as {
      measuredAt?: string;
      readings: Array<{ metricKey: string; value: number; method?: string }>;
    };
    const entryId = '00000000-0000-4000-8000-00000000e001';
    return HttpResponse.json(
      {
        data: {
          entryId,
          items: body.readings.map((reading) =>
            mockMeasurement(reading.metricKey, reading.value, {
              entryId,
              method: reading.method ?? 'unspecified',
              measuredAt: body.measuredAt ?? new Date().toISOString(),
            }),
          ),
        },
      },
      { status: 201 },
    );
  }),

  // Daily check-ins (#56, E2.4): nothing checked in yet, a PUT that echoes
  // the body back as the stored day, and a DELETE that succeeds.
  http.get(`${API_BASE}/check-ins/today`, () => {
    return HttpResponse.json({ data: mockTodayCheckInEmpty });
  }),

  http.get(`${API_BASE}/check-ins`, () => {
    return HttpResponse.json({ data: { items: [] } });
  }),

  http.put(`${API_BASE}/check-ins/:date`, async ({ request, params }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        date: params.date,
        energy: body.energy ?? null,
        sleepQuality: body.sleepQuality ?? null,
        soreness: body.soreness ?? null,
        stress: body.stress ?? null,
        note: body.note ?? null,
        updatedAt: new Date().toISOString(),
      },
    });
  }),

  http.delete(`${API_BASE}/check-ins/:date`, () => {
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(`${API_BASE}/user-settings`, () => {
    return HttpResponse.json({ data: mockUserSettings });
  }),

  http.put(`${API_BASE}/user-settings`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        ...mockUserSettings,
        ...body,
        version: mockUserSettings.version + 1,
        updatedAt: new Date().toISOString(),
      },
    });
  }),

  http.patch(`${API_BASE}/user-settings`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        ...mockUserSettings,
        ...body,
        version: mockUserSettings.version + 1,
        updatedAt: new Date().toISOString(),
      },
    });
  }),

  // Profile picture endpoints (#367) — POST to upload, DELETE to remove.
  // Both return `{ settings, profileImageUrl }` after the client's `data` unwrap.
  http.post(`${API_BASE}/user-settings/profile-image`, () => {
    return HttpResponse.json({
      data: {
        settings: {
          ...mockUserSettings,
          profile: {
            ...mockUserSettings.profile,
            imageSource: 'upload',
            imageObjectId: 'mock-object-id',
          },
          version: mockUserSettings.version + 1,
          updatedAt: new Date().toISOString(),
        },
        profileImageUrl: 'https://example.com/uploaded-mock.jpg',
      },
    });
  }),

  // Personal access tokens. `DELETE /pat/:id/permanent` (EnterpriseAppBase#1225)
  // removes a revoked or expired token for good; the API answers 409 for an
  // active one and 404 for an unknown id. Tests that need those refusals
  // override with `server.use`. `DELETE /pat/:id` stays the revoke call.
  http.get(`${API_BASE}/pat`, () => HttpResponse.json({ data: [] })),
  http.delete(`${API_BASE}/pat/:id/permanent`, () => new HttpResponse(null, { status: 204 })),
  http.delete(`${API_BASE}/pat/:id`, () => new HttpResponse(null, { status: 204 })),

  http.delete(`${API_BASE}/user-settings/profile-image`, () => {
    return HttpResponse.json({
      data: {
        settings: {
          ...mockUserSettings,
          profile: {
            ...mockUserSettings.profile,
            imageSource: 'provider',
            imageObjectId: null,
          },
          version: mockUserSettings.version + 1,
          updatedAt: new Date().toISOString(),
        },
        profileImageUrl: null,
      },
    });
  }),

  // System settings endpoints
  http.get(`${API_BASE}/system-settings`, () => {
    return HttpResponse.json({ data: mockSystemSettings });
  }),

  http.patch(`${API_BASE}/system-settings`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        ...mockSystemSettings,
        ...body,
        version: mockSystemSettings.version + 1,
        updatedAt: new Date().toISOString(),
      },
    });
  }),

  http.put(`${API_BASE}/system-settings`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: {
        ...body,
        updatedAt: new Date().toISOString(),
        updatedBy: null,
        version: 1,
      },
    });
  }),

  // Users endpoints
  http.get(`${API_BASE}/users`, () => {
    return HttpResponse.json({
      items: [
        {
          id: mockUser.id,
          email: mockUser.email,
          displayName: mockUser.displayName,
          providerDisplayName: 'Test User (Provider)',
          profileImageUrl: mockUser.profileImageUrl,
          providerProfileImageUrl: null,
          isActive: mockUser.isActive,
          roles: mockUser.roles.map((r) => r.name),
          createdAt: mockUser.createdAt,
          updatedAt: mockUser.createdAt,
        },
      ],
      total: 1,
      page: 1,
      pageSize: 10,
      totalPages: 1,
    });
  }),

  http.get(`${API_BASE}/users/:id`, ({ params }) => {
    if (params.id === mockUser.id) {
      return HttpResponse.json({ data: mockUser });
    }
    return new HttpResponse(null, { status: 404 });
  }),

  http.patch(`${API_BASE}/users/:id`, async ({ params, request }) => {
    if (params.id === mockUser.id) {
      const body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json({
        id: mockUser.id,
        email: mockUser.email,
        displayName: (body.displayName as string | null) ?? mockUser.displayName,
        providerDisplayName: 'Test User (Provider)',
        profileImageUrl: mockUser.profileImageUrl,
        providerProfileImageUrl: null,
        isActive: body.isActive !== undefined ? (body.isActive as boolean) : mockUser.isActive,
        roles: mockUser.roles.map((r) => r.name),
        createdAt: mockUser.createdAt,
        updatedAt: new Date().toISOString(),
      });
    }
    return HttpResponse.json({ message: 'Not found' }, { status: 404 });
  }),

  http.put(`${API_BASE}/users/:id/roles`, async ({ params, request }) => {
    if (params.id === mockUser.id) {
      const body = (await request.json()) as { roles: string[] };
      return HttpResponse.json({
        id: mockUser.id,
        email: mockUser.email,
        displayName: mockUser.displayName,
        providerDisplayName: 'Test User (Provider)',
        profileImageUrl: mockUser.profileImageUrl,
        providerProfileImageUrl: null,
        isActive: mockUser.isActive,
        roles: body.roles,
        createdAt: mockUser.createdAt,
        updatedAt: new Date().toISOString(),
      });
    }
    return HttpResponse.json({ message: 'Not found' }, { status: 404 });
  }),

  // Health exports (#191, H7): nothing exported yet, a POST that queues one,
  // and a status read that answers ready with a fresh signed URL.
  http.get(`${API_BASE}/health/exports`, () => {
    return HttpResponse.json({ data: { items: [] } });
  }),

  http.post(`${API_BASE}/health/exports`, async ({ request }) => {
    const body = (await request.json()) as Partial<ReturnType<typeof mockHealthExport>>;
    return HttpResponse.json({ data: mockHealthExport({ ...body, status: 'pending' }) }, { status: 202 });
  }),

  http.get(`${API_BASE}/health/exports/:id`, ({ params }) => {
    const id = String(params.id);
    return HttpResponse.json({
      data: mockReadyHealthExport({
        id,
        download: { url: mockHealthExportDownloadUrl(id), expiresAt: new Date(Date.now() + 300_000).toISOString() },
      }),
    });
  }),

  // Health endpoints
  http.get(`${API_BASE}/health/live`, () => {
    return HttpResponse.json({
      data: {
        status: 'ok',
        timestamp: new Date().toISOString(),
      },
    });
  }),

  http.get(`${API_BASE}/health/ready`, () => {
    return HttpResponse.json({
      data: {
        status: 'ok',
        timestamp: new Date().toISOString(),
        checks: {
          database: 'ok',
        },
      },
    });
  }),

  // Device Authorization endpoints
  http.get(`${API_BASE}/auth/device/activate`, ({ request }) => {
    const url = new URL(request.url);
    const code = url.searchParams.get('code');

    // Default success response
    return HttpResponse.json({
      data: {
        userCode: code || 'ABCD-1234',
        clientInfo: {
          deviceName: 'My Smart TV',
          userAgent: 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36',
          ipAddress: '192.168.1.100',
        },
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      },
    });
  }),

  http.post(`${API_BASE}/auth/device/authorize`, async ({ request }) => {
    const body = (await request.json()) as { userCode: string; approve: boolean };

    return HttpResponse.json({
      data: {
        success: body.approve,
        message: body.approve
          ? 'Device authorized successfully!'
          : 'Device access denied.',
      },
    });
  }),

  // ===========================================================================
  // AI (issue #425, epic #419). Fixtures live in `./fixtures/ai.ts` so the page
  // stories (#429, #430, #434) reuse them. `GET /ai/config` defaults to AI
  // DISABLED — a fresh deployment; override it per test to switch AI on.
  // ===========================================================================

  // ===========================================================================
  // Telemetry (issue #537, epic #528). `GET /telemetry/config` defaults to
  // UNAVAILABLE — a deployment without a telemetry store. Fixtures live in
  // `./fixtures/telemetry.ts`.
  // ===========================================================================

  http.get(`${API_BASE}/telemetry/config`, () => {
    return HttpResponse.json({ data: mockTelemetryPublicConfigDisabled });
  }),

  http.get(`${API_BASE}/admin/telemetry/config`, () => {
    return HttpResponse.json({ data: mockTelemetryAdminConfig });
  }),

  http.put(`${API_BASE}/admin/telemetry/config`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    const ifMatch = request.headers.get('If-Match');
    if (ifMatch !== null && Number(ifMatch) !== mockTelemetryAdminConfig.version) {
      return HttpResponse.json(
        { code: 'CONFLICT', message: 'The telemetry configuration was changed by someone else' },
        { status: 409 },
      );
    }
    // `instanceId` absent keeps the stored value; the effective one follows (#565).
    const instanceId =
      'instanceId' in body ? (body.instanceId as string | null) : mockTelemetryAdminConfig.instanceId;
    return HttpResponse.json({
      data: {
        ...mockTelemetryAdminConfig,
        ...body,
        instanceId,
        instanceIdEffective: instanceId ?? mockTelemetryAdminConfig.instanceIdDefault,
        version: mockTelemetryAdminConfig.version + 1,
      },
    });
  }),

  http.get(`${API_BASE}/admin/telemetry/status`, () => {
    return HttpResponse.json({ data: mockTelemetryStatus });
  }),

  // GreptimeDB connection (#558). If-Match is checked against the stored
  // connection's OWN version, never `/config`'s.
  http.get(`${API_BASE}/admin/telemetry/connection`, () => {
    return HttpResponse.json({ data: mockTelemetryConnectionStored });
  }),

  http.put(`${API_BASE}/admin/telemetry/connection`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    const ifMatch = request.headers.get('If-Match');
    if (ifMatch !== null && Number(ifMatch) !== mockTelemetryConnectionStored.version) {
      return HttpResponse.json(
        { code: 'CONFLICT', message: 'The telemetry connection was changed by someone else' },
        { status: 409 },
      );
    }
    // Omitted, null or blank host is automatic (#562, #570): the deployment
    // supplies the rest, and every other field is ignored.
    const rawHost = body.host;
    const host = typeof rawHost === 'string' && rawHost.trim() ? rawHost.trim() : null;
    if (host === null) {
      return HttpResponse.json({
        data: {
          ...mockTelemetryConnectionAutomaticStored,
          version: mockTelemetryConnectionStored.version + 1,
        },
      });
    }
    const { readerPassword: _reader, adminPassword: _admin, host: _host, ...rest } = body;
    return HttpResponse.json({
      data: {
        ...mockTelemetryConnectionCustomStored,
        ...rest,
        host,
        effectiveHost: host,
        version: mockTelemetryConnectionStored.version + 1,
      },
    });
  }),

  http.delete(`${API_BASE}/admin/telemetry/connection`, () => {
    return HttpResponse.json({ data: mockTelemetryConnectionEnvironment });
  }),

  http.post(`${API_BASE}/admin/telemetry/connection/test`, async ({ request }) => {
    const body = (await request.json()) as { host?: string | null };
    const host = typeof body.host === 'string' && body.host.trim() ? body.host.trim() : null;
    return HttpResponse.json({
      data: {
        ...mockTelemetryConnectionTestResult,
        host: host ?? mockTelemetryConnectionTestResult.host,
        hostMode: host ? 'custom' : 'auto',
      },
    });
  }),

  // Telemetry services (#567). Defaults to a healthy, deployed stack.
  http.get(`${API_BASE}/admin/telemetry/stack`, () => {
    return HttpResponse.json({ data: mockTelemetryStackRunning });
  }),

  http.post(`${API_BASE}/admin/telemetry/stack/deploy`, () => {
    return HttpResponse.json({ data: { jobId: 'job-deploy-1' } }, { status: 202 });
  }),

  http.get(`${API_BASE}/admin/telemetry/schema`, () => {
    return HttpResponse.json({ data: mockTelemetrySchema });
  }),

  http.post(`${API_BASE}/admin/telemetry/query`, () => {
    return HttpResponse.json({ data: mockTelemetryQueryResult });
  }),

  http.post(`${API_BASE}/admin/telemetry/export`, () => {
    return new HttpResponse('a,b\n1,2\n', {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename=telemetry-1.csv',
        'X-Telemetry-Row-Count': '1',
        'X-Telemetry-Truncated': 'false',
      },
    });
  }),

  http.get(`${API_BASE}/ai/config`, () => {
    return HttpResponse.json({ data: mockAiPublicConfigDisabled });
  }),

  http.get(`${API_BASE}/admin/ai/config`, () => {
    return HttpResponse.json({ data: mockAiAdminConfig });
  }),

  // PUT is a FULL REPLACE (#428): for each provider in the body, an omitted,
  // '' or null `baseUrl` clears the override; an omitted or null
  // `maxOutputTokensCap` clears the cap. A provider left out keeps its row.
  http.put(`${API_BASE}/admin/ai/config`, async ({ request }) => {
    const body = (await request.json()) as AiAdminConfigInput;
    const ifMatch = request.headers.get('If-Match');
    if (ifMatch !== null && Number(ifMatch) !== mockAiAdminConfig.version) {
      return HttpResponse.json(
        { code: 'CONFLICT', message: 'The AI configuration was changed by someone else' },
        { status: 409 },
      );
    }
    for (const [id, entry] of Object.entries(body.providers)) {
      const known = mockAiAdminConfig.providers.find((provider) => provider.id === id);
      if (!known) {
        return HttpResponse.json(
          { code: 'BAD_REQUEST', message: `Unknown AI provider: ${id}`, details: { reason: 'AI_UNKNOWN_PROVIDER' } },
          { status: 400 },
        );
      }
      // #448: a field the provider does not list in `settingsFields` is refused.
      const allowed = new Set<string>(['enabled', ...(known.settingsFields ?? ['baseUrl'])]);
      const field = Object.keys(entry).find((key) => !allowed.has(key));
      if (field) {
        return HttpResponse.json(
          {
            code: 'BAD_REQUEST',
            message: `The ${id} provider does not accept ${field}`,
            details: { reason: 'AI_PROVIDER_FIELD_UNSUPPORTED', provider: id, field },
          },
          { status: 400 },
        );
      }
    }
    return HttpResponse.json({
      data: {
        ...mockAiAdminConfig,
        enabled: body.enabled,
        keyPolicy: body.keyPolicy,
        logPromptContent: body.logPromptContent,
        defaults: {
          maxOutputTokensCap: body.defaults.maxOutputTokensCap ?? null,
          allowBackgroundRuns: body.defaults.allowBackgroundRuns,
        },
        hostedTools: body.hostedTools ?? mockAiAdminConfig.hostedTools,
        // Omitted keeps the stored value; sent, it replaces it wholesale (#450).
        limits: body.limits ?? mockAiAdminConfig.limits,
        providers: mockAiAdminConfig.providers.map((provider) => {
          const next = body.providers[provider.id];
          if (!next) return provider;
          return {
            ...provider,
            enabled: next.enabled,
            baseUrl: next.baseUrl || null,
            apiVersion: next.apiVersion || null,
            apiStyle: next.apiStyle ?? null,
            deployments: next.deployments && Object.keys(next.deployments).length > 0 ? next.deployments : null,
            requiresKey: next.requiresKey ?? null,
          };
        }),
        version: mockAiAdminConfig.version + 1,
      } satisfies AiAdminConfig,
    });
  }),

  http.put(`${API_BASE}/admin/ai/providers/:provider/key`, () => {
    return HttpResponse.json({ data: mockAiAdminConfig });
  }),

  http.delete(`${API_BASE}/admin/ai/providers/:provider/key`, () => {
    return HttpResponse.json({
      data: {
        ...mockAiAdminConfig,
        providers: mockAiAdminConfig.providers.map((provider) => ({
          ...provider,
          keyStatus: { configured: false, hint: null, updatedAt: null, updatedByUserId: null },
        })),
        warnings: [],
      } satisfies AiAdminConfigWithWarnings,
    });
  }),

  http.post(`${API_BASE}/admin/ai/providers/:provider/test`, () => {
    // Always 200 — the outcome is in the body.
    return HttpResponse.json({ data: mockAiProbeResultPassed });
  }),

  http.get(`${API_BASE}/admin/ai/models`, () => {
    return HttpResponse.json({ data: mockAiModelList });
  }),

  http.post(`${API_BASE}/admin/ai/models/refresh`, () => {
    return HttpResponse.json({ data: { jobId: 'job-ai-refresh-1', status: 'pending' } });
  }),

  http.patch(`${API_BASE}/admin/ai/models/:id`, async ({ params, request }) => {
    const body = (await request.json()) as AiModelUpdateInput;
    const model = mockAiModels.find((entry) => entry.id === params.id);
    if (!model) {
      return HttpResponse.json({ code: 'NOT_FOUND', message: 'Model not found' }, { status: 404 });
    }
    if (body.enabled && model.deprecatedAt) {
      return HttpResponse.json(
        { code: 'CONFLICT', message: 'This model has been withdrawn by the provider', details: { reason: 'AI_MODEL_DEPRECATED' } },
        { status: 409 },
      );
    }
    if (body.enabled && model.capabilitySource === 'unclassified' && !body.capabilities) {
      return HttpResponse.json(
        { code: 'BAD_REQUEST', message: 'Classify this model before enabling it', details: { reason: 'AI_MODEL_UNCLASSIFIED' } },
        { status: 400 },
      );
    }
    return HttpResponse.json({
      data: {
        ...model,
        ...body,
        ...(body.capabilities ? { capabilitySource: 'admin_override' as const } : {}),
      } satisfies AiModel,
    });
  }),

  // Usage aggregates (#443 contract, #444 UI): a populated report for
  // whichever `groupBy` was asked for.
  http.get(`${API_BASE}/admin/ai/usage`, ({ request }) => {
    const groupBy = (new URL(request.url).searchParams.get('groupBy') ?? 'day') as AiUsageGroupBy;
    return HttpResponse.json({ data: mockAiUsageReport(groupBy) });
  }),

  http.get(`${API_BASE}/ai/usage/me`, ({ request }) => {
    const groupBy = (new URL(request.url).searchParams.get('groupBy') ?? 'day') as AiUsageGroupBy;
    return HttpResponse.json({ data: mockAiUsageReport(groupBy) });
  }),

  http.get(`${API_BASE}/ai/keys`, () => {
    return HttpResponse.json({ data: mockUserAiKeys });
  }),

  http.put(`${API_BASE}/ai/keys/:provider`, ({ params }) => {
    return HttpResponse.json({
      data: { ...mockUserAiKeys[0], provider: String(params.provider) },
    });
  }),

  http.delete(`${API_BASE}/ai/keys/:provider`, () => {
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(`${API_BASE}/ai/keys/:provider/test`, () => {
    return HttpResponse.json({ data: mockAiProbeResultPassed });
  }),

  http.get(`${API_BASE}/ai/models`, () => {
    return HttpResponse.json({ data: mockUsableAiModels });
  }),

  // Every AI feature resolved for the caller (#173): all ready by default.
  http.get(`${API_BASE}/ai/features`, () => {
    return HttpResponse.json({ data: mockAiFeaturesView() });
  }),

  // AI Coach settings (E7.3, #243): the gallery, the caller's view, the policy.
  http.get(`${API_BASE}/coach/personas`, () => {
    return HttpResponse.json({ data: mockCoachPersonas() });
  }),

  http.get(`${API_BASE}/coach/settings`, () => {
    return HttpResponse.json({ data: mockCoachSettingsView() });
  }),

  http.get(`${API_BASE}/admin/coach/settings`, () => {
    return HttpResponse.json({ data: mockSystemCoachSettings });
  }),

  // AI Coach engagement stats (E7.11, #251): nothing sent by default.
  http.get(`${API_BASE}/admin/coach/stats`, () => {
    return HttpResponse.json({ data: mockEmptyCoachStats });
  }),

  // The /coach page (E7.8, #248): the header, an empty timeline, the E7.5
  // opened/feedback signals (204) and a short chat stream.
  http.get(`${API_BASE}/coach/state`, () => {
    return HttpResponse.json({ data: mockCoachState() });
  }),

  http.get(`${API_BASE}/coach/messages`, () => {
    return HttpResponse.json({ data: { items: [], nextCursor: null } });
  }),

  // "Start over" (#323): a soft clear, 204.
  http.post(`${API_BASE}/coach/chat/clear`, () => new HttpResponse(null, { status: 204 })),

  http.post(`${API_BASE}/coach/messages/:id/opened`, () => new HttpResponse(null, { status: 204 })),

  http.post(`${API_BASE}/coach/messages/:id/feedback`, () => new HttpResponse(null, { status: 204 })),

  // On-demand Listen (#259): generation starts on the POST (202), the first
  // poll finds it ready.
  http.post(`${API_BASE}/coach/messages/:id/audio`, () => {
    return HttpResponse.json({ data: mockCoachAudioPending() }, { status: 202 });
  }),

  http.get(`${API_BASE}/coach/messages/:id/audio`, () => {
    return HttpResponse.json({ data: mockCoachAudioReady() });
  }),

  http.post(`${API_BASE}/coach/chat/stream`, () => {
    return new HttpResponse(coachSseBody(mockCoachChatFrames), {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
    });
  }),

  // Training agents: role states and the typical-plan estimate.
  http.get(`${API_BASE}/ai/training/models`, () => {
    return HttpResponse.json({ data: mockTrainingModelsView });
  }),

  http.post(`${API_BASE}/ai/training/estimate`, () => {
    return HttpResponse.json({ data: mockTrainingRunEstimate });
  }),

  // The opt-in AI health summary (H8, #192): off by default, a runnable model,
  // data present, no summary yet. Consent echoes the choice; refresh queues.
  http.get(`${API_BASE}/ai/training/health-summary`, () => {
    return HttpResponse.json({ data: mockHealthSummaryView() });
  }),

  http.put(`${API_BASE}/ai/training/health-summary/consent`, async ({ request }) => {
    const body = (await request.json()) as { enabled: boolean };
    return HttpResponse.json({
      data: mockHealthSummaryView({
        enabled: body.enabled,
        consentedAt: body.enabled ? new Date().toISOString() : null,
        pending: body.enabled,
      }),
    });
  }),

  http.post(`${API_BASE}/ai/training/health-summary/refresh`, () => {
    return HttpResponse.json({ data: mockHealthSummaryView({ enabled: true, pending: true }) }, { status: 202 });
  }),

  // Agent usage (E6.3): one run's usage by step, and one month (no typical
  // numbers by default, so no "Typically about N tokens" hint appears).
  http.get(`${API_BASE}/ai/training/runs/:runId/usage`, ({ params }) => {
    return HttpResponse.json({ data: mockRunUsage({ runId: String(params.runId) }) });
  }),

  http.get(`${API_BASE}/ai/training/usage`, ({ request }) => {
    const month = new URL(request.url).searchParams.get('month') ?? undefined;
    return HttpResponse.json({ data: mockMonthlyUsage(month ? { month } : {}) });
  }),

  // A plan's change log (E5.8 banners read its first page): empty by default.
  http.get(`${API_BASE}/programs/:id/change-log`, () => {
    return HttpResponse.json({ data: { items: [], nextCursor: null } });
  }),

  http.post(`${API_BASE}/ai/responses/stream`, () => {
    return new HttpResponse(toSseBody(mockAiStreamEvents), {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
    });
  }),

  http.post(`${API_BASE}/ai/responses`, () => {
    return HttpResponse.json({ data: mockAiResponse });
  }),

  http.post(`${API_BASE}/ai/runs`, () => {
    return HttpResponse.json({ data: { runId: mockAiRun.id, jobId: 'job-ai-run-1' } }, { status: 202 });
  }),

  http.get(`${API_BASE}/ai/runs/:id`, ({ params }) => {
    const id = String(params.id);
    const run = id.startsWith(MOCK_IMAGE_RUN_PREFIX)
      ? mockAiImageRun
      : id.startsWith('run_transcribe')
        ? mockMediaRun(id, mockAiTranscriptionRunOutput)
        : id.startsWith('run_speech')
          ? mockMediaRun(id, mockAiSpeechRunOutput)
          : mockAiRun;
    return HttpResponse.json({ data: { ...run, id } });
  }),

  // Embeddings (#440): synchronous, one deterministic vector per input.
  http.post(`${API_BASE}/ai/embeddings`, async ({ request }) => {
    const body = (await request.json()) as { input: string | string[]; dimensions?: number };
    return HttpResponse.json({ data: mockAiEmbeddingsFor(body.input, body.dimensions) });
  }),

  // Image runs (#437): always 202, then polled through `GET /ai/runs/:id`.
  http.post(`${API_BASE}/ai/images`, () => {
    return HttpResponse.json({ data: { runId: 'run_img_1', jobId: 'job-ai-image-1' } }, { status: 202 });
  }),

  http.post(`${API_BASE}/ai/images/edits`, () => {
    return HttpResponse.json({ data: { runId: 'run_img_edit_1', jobId: 'job-ai-image-2' } }, { status: 202 });
  }),

  // Audio runs (#438, #439): always 202, then polled through `GET /ai/runs/:id`.
  http.post(`${API_BASE}/ai/audio/transcriptions`, () => {
    return HttpResponse.json({ data: { runId: 'run_transcribe_1', jobId: 'job-ai-audio-1' } }, { status: 202 });
  }),

  http.post(`${API_BASE}/ai/audio/speech`, () => {
    return HttpResponse.json({ data: { runId: 'run_speech_1', jobId: 'job-ai-audio-2' } }, { status: 202 });
  }),

  // Onboarding (#203): by default the welcome has been seen and the checklist
  // dismissed, so no existing suite is interrupted by the welcome dialog or a
  // Today card. Suites that exercise onboarding install their own handler.
  http.get(`${API_BASE}/onboarding`, () =>
    HttpResponse.json({
      data: {
        welcomeSeenAt: '2026-01-01T00:00:00.000Z',
        checklistDismissedAt: '2026-01-01T00:00:00.000Z',
        goal: null,
        user: { steps: [], completed: 0, total: 0 },
        admin: null,
      },
    }),
  ),

  // Gyms (E3.3): nobody has a gym yet, and the catalog is empty. Suites that
  // exercise the gym pages install their own stateful API
  // (`fixtures/gyms.ts`).
  http.get(`${API_BASE}/gyms`, () => HttpResponse.json({ data: [] })),
  http.get(`${API_BASE}/equipment-types`, () => HttpResponse.json({ data: [] })),
  http.get(`${API_BASE}/capabilities`, () => HttpResponse.json({ data: [] })),

  // Exercise library (E4.1): empty by default. Suites that exercise the
  // library install their own stateful API (`fixtures/exercises.ts`).
  http.get(`${API_BASE}/exercises`, () => HttpResponse.json({ data: [] })),
  // E4.4: no history by default ("First time logging this exercise").
  http.get(`${API_BASE}/exercises/:id/history`, ({ params }) =>
    HttpResponse.json({
      data: {
        exerciseId: String(params.id),
        lastTime: null,
        recent: [],
        records: { maxWeightKg: null, maxReps: null, bestE1rmKg: null },
      },
    }),
  ),

  // Workouts (E4.3): none yet. Suites that log workouts install their own
  // stateful API (`fixtures/workouts.ts`).
  // E4.6: the Today card's summary for a user with no workouts.
  http.get(`${API_BASE}/workouts/summary`, () =>
    HttpResponse.json({
      data: { inProgress: null, last: null, thisWeek: { workoutCount: 0, weekStart: '2026-09-28' }, daysSinceLast: null },
    }),
  ),
  http.get(`${API_BASE}/workouts`, () =>
    HttpResponse.json({ data: { items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 } }),
  ),

  // Activity goals (#268): none yet. Suites that create or check in install
  // their own stateful API (`fixtures/goals.ts`).
  http.get(`${API_BASE}/goals/progress`, () => HttpResponse.json({ data: [] })),
  http.get(`${API_BASE}/goals/templates`, () => HttpResponse.json({ data: [] })),
  http.get(`${API_BASE}/goals`, () => HttpResponse.json({ data: [] })),

  // Storage status (#204): configured by default, so no upload control is
  // swapped for a "not enabled" notice in existing suites.
  http.get(`${API_BASE}/storage/status`, () => HttpResponse.json({ data: { configured: true } })),

  // Activation metrics (#212): an empty cohort by default.
  http.get(`${API_BASE}/admin/onboarding/metrics`, ({ request }) => {
    const days = Number(new URL(request.url).searchParams.get('days') ?? 30);
    return HttpResponse.json({
      data: {
        windowDays: Number.isFinite(days) ? days : 30,
        activationWindowDays: 7,
        cohortSize: 0,
        eligible: 0,
        activated: 0,
        activationRate: null,
        medianHoursToFirstWorkout: null,
        steps: [
          { id: 'health_profile', completed: 0, rate: null },
          { id: 'gym', completed: 0, rate: null },
          { id: 'first_workout', completed: 0, rate: null },
          { id: 'ai_plan', completed: 0, rate: null },
        ],
      },
    });
  }),

  // Storage objects (#445 playground inputs/outputs): an upload answers
  // `processing`, a read answers `ready`, and a download is a signed URL.
  http.post(`${API_BASE}/storage/objects`, () => {
    return HttpResponse.json({ data: mockStorageObject() }, { status: 201 });
  }),

  http.get(`${API_BASE}/storage/objects/:id/download`, ({ params }) => {
    return HttpResponse.json({ data: { url: mockSignedUrl(String(params.id)), expiresIn: 300 } });
  }),

  http.get(`${API_BASE}/storage/objects/:id`, ({ params }) => {
    return HttpResponse.json({ data: mockStorageObject({ id: String(params.id), status: 'ready' }) });
  }),

  // User memory (#325): a populated list; writes echo a memory.
  http.get(`${API_BASE}/memories`, () => {
    return HttpResponse.json({ data: mockMemoryListView() });
  }),

  http.post(`${API_BASE}/memories`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({ data: mockMemory({ id: 'new-memory', ...body }) }, { status: 201 });
  }),

  http.patch(`${API_BASE}/memories/:id`, async ({ params, request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({ data: mockMemory({ id: String(params.id), ...body }) });
  }),

  http.post(`${API_BASE}/memories/:id/restore`, ({ params }) => {
    return HttpResponse.json({ data: mockMemory({ id: String(params.id) }) });
  }),

  http.delete(`${API_BASE}/memories/:id`, () => new HttpResponse(null, { status: 204 })),

  http.delete(`${API_BASE}/memories`, () => new HttpResponse(null, { status: 204 })),

  http.post(`${API_BASE}/ai/runs/:id/cancel`, ({ params }) => {
    return HttpResponse.json({
      data: { ...mockAiRun, id: String(params.id), status: 'cancelled', output: null },
    });
  }),
];
