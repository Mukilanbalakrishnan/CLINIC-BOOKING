import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Save, CheckCircle2, AlertTriangle, UserCog } from 'lucide-react';
import { api } from '../lib/api';
import type { PermissionsMap } from '../types';
import { SectionCard } from '../components/ui/DataCard';

interface RoleRecord {
  id: string;
  name: string;
  description: string;
  permissions: PermissionsMap;
}

interface RolesApiResponse {
  roles: RoleRecord[];
  modules: string[];
  actions: string[];
}

interface StaffOption {
  id: string;
  full_name: string;
  email: string;
  role: string;
}

interface UserPermResponse {
  userId: string;
  fullName: string;
  role: string;
  overrides: Array<{ module: string; action: string; allowed: boolean }>;
  effective: PermissionsMap;
}

export function AdminRolesPage() {
  const queryClient = useQueryClient();
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [matrixDraft, setMatrixDraft] = useState<PermissionsMap>({});
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [userMatrixDraft, setUserMatrixDraft] = useState<PermissionsMap>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data, isLoading } = useQuery<RolesApiResponse>({
    queryKey: ['admin-roles'],
    queryFn: async () => (await api.get('/roles')).data.data,
  });

  const { data: users = [] } = useQuery<StaffOption[]>({
    queryKey: ['admin-roles-users'],
    queryFn: async () => (await api.get('/users')).data.data,
  });

  const { data: userPermData } = useQuery<UserPermResponse>({
    queryKey: ['admin-user-perms', selectedUserId],
    enabled: Boolean(selectedUserId),
    queryFn: async () => (await api.get(`/roles/users/${selectedUserId}/permissions`)).data.data,
  });

  const activeRole =
    data?.roles.find((r) => r.id === selectedRoleId) || data?.roles[0] || null;

  useEffect(() => {
    if (activeRole) {
      setSelectedRoleId(activeRole.id);
      setMatrixDraft(JSON.parse(JSON.stringify(activeRole.permissions)));
    }
  }, [activeRole?.id, data]);

  useEffect(() => {
    if (userPermData?.effective) {
      setUserMatrixDraft(JSON.parse(JSON.stringify(userPermData.effective)));
    }
  }, [userPermData]);

  const saveRoleMutation = useMutation({
    mutationFn: async () => {
      if (!activeRole || !data) return;
      const items: Array<{ module: string; action: string; allowed: boolean }> = [];
      for (const mod of data.modules) {
        for (const act of data.actions) {
          items.push({
            module: mod,
            action: act,
            allowed: Boolean(matrixDraft[mod]?.[act]),
          });
        }
      }
      await api.put(`/roles/${activeRole.id}/permissions`, { permissions: items });
    },
    onSuccess: () => {
      setFeedback({ type: 'ok', text: `Saved permissions for ${activeRole?.name}.` });
      queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
    },
    onError: (err: any) => {
      setFeedback({
        type: 'err',
        text: err?.response?.data?.error?.message || 'Failed to update role permissions.',
      });
    },
  });

  const saveUserMutation = useMutation({
    mutationFn: async () => {
      if (!selectedUserId || !data) return;
      const items: Array<{ module: string; action: string; allowed: boolean }> = [];
      for (const mod of data.modules) {
        for (const act of data.actions) {
          items.push({
            module: mod,
            action: act,
            allowed: Boolean(userMatrixDraft[mod]?.[act]),
          });
        }
      }
      await api.put(`/roles/users/${selectedUserId}/permissions`, { permissions: items });
    },
    onSuccess: () => {
      setFeedback({ type: 'ok', text: `Saved user permission overrides.` });
      queryClient.invalidateQueries({ queryKey: ['admin-user-perms', selectedUserId] });
    },
    onError: (err: any) => {
      setFeedback({
        type: 'err',
        text: err?.response?.data?.error?.message || 'Failed to update user overrides.',
      });
    },
  });

  const toggleCell = (
    setter: React.Dispatch<React.SetStateAction<PermissionsMap>>,
    mod: string,
    act: string
  ) => {
    setter((prev) => ({
      ...prev,
      [mod]: {
        ...(prev[mod] || {}),
        [act]: !prev[mod]?.[act],
      },
    }));
  };

  if (isLoading || !data) {
    return (
      <div className="surface-card p-8 text-center text-xs text-slate-500">
        Loading roles and permission matrix...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Roles & Permissions</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Server-enforced RBAC matrix by module and action, plus individual staff permission overrides.
        </p>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <SectionCard
        title="Role Permission Matrix"
        subtitle={activeRole?.description || 'Select a role to view or configure permissions'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeRole?.id || ''}
              onChange={(e) => setSelectedRoleId(e.target.value)}
              className="text-xs px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-slate-800"
            >
              {data.roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={saveRoleMutation.isPending || activeRole?.name === 'SUPER_ADMIN'}
              onClick={() => saveRoleMutation.mutate()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
            >
              <Save className="h-3.5 w-3.5" />
              {saveRoleMutation.isPending ? 'Saving...' : 'Save Role Matrix'}
            </button>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                <th className="py-2.5 pr-4">Module</th>
                {data.actions.map((act) => (
                  <th key={act} className="py-2.5 px-2 text-center">
                    {act}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.modules.map((mod) => (
                <tr key={mod} className="hover:bg-slate-50/70">
                  <td className="py-2 pr-4 font-semibold text-slate-800 capitalize">
                    {mod.replace(/_/g, ' ')}
                  </td>
                  {data.actions.map((act) => (
                    <td key={act} className="py-2 px-2 text-center">
                      <input
                        type="checkbox"
                        checked={Boolean(matrixDraft[mod]?.[act])}
                        disabled={activeRole?.name === 'SUPER_ADMIN'}
                        onChange={() => toggleCell(setMatrixDraft, mod, act)}
                        className="h-4 w-4 accent-teal-700 cursor-pointer disabled:opacity-50"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard
        title="Per-User Permission Overrides"
        subtitle="Grant or restrict individual staff permissions beyond their base role"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <UserCog className="h-4 w-4 text-slate-400" />
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="text-xs px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value="">Select staff / user account...</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name} ({u.role})
                </option>
              ))}
            </select>
            {selectedUserId && (
              <button
                type="button"
                disabled={saveUserMutation.isPending}
                onClick={() => saveUserMutation.mutate()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {saveUserMutation.isPending ? 'Saving...' : 'Save User Overrides'}
              </button>
            )}
          </div>
        }
      >
        {!selectedUserId ? (
          <p className="text-xs text-slate-500">
            Select a receptionist, doctor, or staff member above to configure custom permission overrides.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 pr-4">Module</th>
                  {data.actions.map((act) => (
                    <th key={act} className="py-2.5 px-2 text-center">
                      {act}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.modules.map((mod) => (
                  <tr key={mod} className="hover:bg-slate-50/70">
                    <td className="py-2 pr-4 font-semibold text-slate-800 capitalize">
                      {mod.replace(/_/g, ' ')}
                    </td>
                    {data.actions.map((act) => (
                      <td key={act} className="py-2 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(userMatrixDraft[mod]?.[act])}
                          onChange={() => toggleCell(setUserMatrixDraft, mod, act)}
                          className="h-4 w-4 accent-teal-700 cursor-pointer"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
