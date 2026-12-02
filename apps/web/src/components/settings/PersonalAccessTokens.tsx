/**
 * Settings → Personal access tokens (issue #67, epic #51).
 *
 * Two things this migration deletes rather than wraps:
 *
 *  - The `{isLoading ? <CircularProgress/> : ...}` ternary. `loading` is a
 *    prop; the table stays mounted across the refetch that follows every
 *    create, revoke and delete.
 *  - The bare `<Box sx={{ overflowX: 'auto' }}>` around the table. `DataTable`
 *    owns its own scroll container, and a second one nested outside it gives
 *    the page two independent horizontal scrollers over the same content.
 *
 * The outer `Card` / `CardContent` stays: it is the settings page's section
 * chrome, not table chrome, and it also hosts the "Create Token" button — a
 * table-level action with no row and no selection behind it.
 *
 * The list stays UNPAGINATED. `GET /api/pat` returns the caller's whole token
 * list in one response, so there is no server page to ask for; client-side
 * pagination would be legal (the page may slice what it already holds) but
 * would be chrome over a list that is a handful of rows for every real user.
 * Client-side FILTERING is not legal, which is why no column here declares
 * `filterable` — see `patColumns.tsx`.
 */

import { useMemo, useState } from 'react';
import { Alert, Box, Button, Card, CardContent, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import BlockIcon from '@mui/icons-material/Block';
import DeleteForeverIcon from '@mui/icons-material/DeleteForever';
import { DataTable } from '../datatable';
import type { DataTableRowAction } from '../datatable';
import { usePersonalAccessTokens } from '../../hooks/usePersonalAccessTokens';
import { CreatePatDialog } from './CreatePatDialog';
import { PatTokenRevealDialog } from './PatTokenRevealDialog';
import type { PatCreatedResponse, PersonalAccessToken } from '../../types';
import { TABLE_ID, buildPatColumns, getTokenStatus } from './patColumns';

export function PersonalAccessTokens() {
  const { tokens, isLoading, error, createToken, revokeToken, deleteToken } =
    usePersonalAccessTokens();

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [revealDialogOpen, setRevealDialogOpen] = useState(false);
  const [createdTokenValue, setCreatedTokenValue] = useState<string | null>(null);
  // The id of the row with a revoke or delete in flight. A row's two actions
  // share it: while either runs, both of that row's controls are off.
  const [busy, setBusy] = useState<string | null>(null);

  const columns = useMemo(() => buildPatColumns(), []);

  const handleCreated = (response: PatCreatedResponse) => {
    setCreatedTokenValue(response.token);
    setRevealDialogOpen(true);
  };

  // Keyed on `busy` (a string id or null — a scalar) and the stable
  // `revokeToken` / `deleteToken` callbacks. Never on `tokens`: the hook
  // refetches after every revoke or delete and hands back brand-new objects.
  //
  // Two actions, so `DataTable` puts them behind one overflow button per row,
  // named "Row actions for <name> (<id>)", in the grid and in the phone card
  // alike; each menu item reads "Revoke" or "Delete". Both stay in every row
  // (disabled, not removed) so a row's shape does not change with its status:
  // Revoke only for an active token, Delete only for a revoked or expired one,
  // which is the rule the API enforces (409 for an active token).
  const rowActions = useMemo(
    () =>
      [
        {
          id: 'revoke',
          label: 'Revoke',
          icon: <BlockIcon fontSize="small" />,
          destructive: true,
          disabled: (token) => getTokenStatus(token) !== 'active' || busy === token.id,
          disabledReason: (token) =>
            getTokenStatus(token) !== 'active' ? 'Only an active token can be revoked' : undefined,
          confirm: {
            title: 'Revoke token?',
            description: (token) =>
              `"${token.name}" will stop working immediately. This cannot be undone.`,
            confirmLabel: 'Revoke',
          },
          onClick: (token) => {
            setBusy(token.id);
            // The hook surfaces the failure in the page's error Alert.
            void revokeToken(token.id)
              .catch(() => undefined)
              .finally(() => setBusy(null));
          },
        },
        {
          id: 'delete',
          label: 'Delete',
          icon: <DeleteForeverIcon fontSize="small" />,
          destructive: true,
          disabled: (token) => getTokenStatus(token) === 'active' || busy === token.id,
          disabledReason: (token) =>
            getTokenStatus(token) === 'active' ? 'Revoke the token before deleting it' : undefined,
          confirm: {
            title: 'Delete token?',
            description: (token) =>
              `"${token.name}" will be removed permanently from your token list. This cannot be undone.`,
            confirmLabel: 'Delete',
          },
          onClick: (token) => {
            setBusy(token.id);
            void deleteToken(token.id)
              .catch(() => undefined)
              .finally(() => setBusy(null));
          },
        },
      ] satisfies DataTableRowAction<PersonalAccessToken>[],
    [busy, revokeToken, deleteToken],
  );

  return (
    <>
      <Card>
        <CardContent>
          {/* Below `sm` (600px) the heading and the button stack, and the
              button takes the full width; from `sm` up they share a row. */}
          <Box
            sx={{
              display: 'flex',
              flexDirection: { xs: 'column', sm: 'row' },
              justifyContent: 'space-between',
              alignItems: { xs: 'stretch', sm: 'flex-start' },
              gap: { xs: 0, sm: 2 },
              mb: { xs: 2, sm: 1 },
            }}
          >
            <Box>
              <Typography variant="h6" gutterBottom>
                Personal Access Tokens
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Create tokens to authenticate API requests without OAuth.
              </Typography>
            </Box>
            <Button
              variant="outlined"
              startIcon={<AddIcon />}
              onClick={() => setCreateDialogOpen(true)}
              size="small"
              sx={{ width: { xs: '100%', sm: 'auto' }, flexShrink: 0 }}
            >
              Create Token
            </Button>
          </Box>

          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}

          <DataTable<PersonalAccessToken>
            tableId={TABLE_ID}
            data-testid="settings-pats-table"
            ariaLabel="Personal access tokens"
            density="compact"
            columns={columns}
            rows={tokens}
            rowId={(token) => token.id}
            loading={isLoading}
            emptyState={
              <Typography variant="body2" color="text.secondary">
                No personal access tokens yet. Create one to get started.
              </Typography>
            }
            rowActions={rowActions}
            csvExport={{ filename: 'personal-access-tokens' }}
          />
        </CardContent>
      </Card>

      <CreatePatDialog
        open={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        onCreated={handleCreated}
        onCreate={createToken}
      />

      <PatTokenRevealDialog
        open={revealDialogOpen}
        onClose={() => {
          setRevealDialogOpen(false);
          setCreatedTokenValue(null);
        }}
        token={createdTokenValue}
      />
    </>
  );
}
