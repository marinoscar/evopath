/**
 * `services/api.ts` personal access token calls: revoke stays
 * `DELETE /pat/:id`; the permanent delete (EnterpriseAppBase#1225) is
 * `DELETE /pat/:id/permanent`, and its refusals surface as `ApiError`.
 */
import { describe, it, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import {
  ApiError,
  deletePersonalAccessToken,
  revokePersonalAccessToken,
} from '../../services/api';

const API = '*/api';

describe('personal access token client', () => {
  it('deletes a token permanently with DELETE /pat/:id/permanent', async () => {
    const seen: Array<{ method: string; path: string }> = [];
    server.use(
      http.delete(`${API}/pat/:id/permanent`, ({ request }) => {
        seen.push({ method: request.method, path: new URL(request.url).pathname });
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await expect(deletePersonalAccessToken('pat-id-2')).resolves.toBeUndefined();
    expect(seen).toEqual([{ method: 'DELETE', path: '/api/pat/pat-id-2/permanent' }]);
  });

  it('still revokes with DELETE /pat/:id', async () => {
    const seen: string[] = [];
    server.use(
      http.delete(`${API}/pat/:id/permanent`, () => {
        seen.push('permanent');
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(`${API}/pat/:id`, ({ request }) => {
        seen.push(new URL(request.url).pathname);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await revokePersonalAccessToken('pat-id-1');
    expect(seen).toEqual(['/api/pat/pat-id-1']);
  });

  it('rejects with an ApiError (409) when the token is still active', async () => {
    server.use(
      http.delete(`${API}/pat/:id/permanent`, () =>
        HttpResponse.json(
          { code: 'CONFLICT', message: 'Revoke the token before deleting it' },
          { status: 409 },
        ),
      ),
    );

    const error = await deletePersonalAccessToken('pat-id-1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(409);
  });
});
