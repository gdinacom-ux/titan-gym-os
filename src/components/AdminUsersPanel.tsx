import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { AuthUser, getAuthHeaders } from '../store/authStore';

export const AdminUsersPanel: React.FC = () => {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingReport, setDownloadingReport] = useState<'pdf' | 'csv' | null>(null);
  const [showCredentials, setShowCredentials] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingPassId, setEditingPassId] = useState<string | null>(null);
  const [editingPassValue, setEditingPassValue] = useState('');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [company, setCompany] = useState('');
  const [creating, setCreating] = useState(false);

  const fetchUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/admin/users', { headers: getAuthHeaders() });
      const data = (await resp.json()) as { users?: AuthUser[]; error?: string };
      if (!resp.ok) {
        setError(data.error || 'No se pudieron cargar los usuarios.');
        return;
      }
      setUsers(data.users || []);
    } catch {
      setError('Error de conexión.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const resp = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          username,
          password,
          displayName: displayName || username,
          company: company || 'Cliente',
          authorized: true,
        }),
      });
      const data = (await resp.json()) as { user?: AuthUser; error?: string };
      if (!resp.ok) {
        setError(data.error || 'No se pudo crear el cliente.');
        return;
      }
      setUsername('');
      setPassword('');
      setDisplayName('');
      setCompany('');
      await fetchUsers();
    } finally {
      setCreating(false);
    }
  };

  const handleToggleAuthorization = async (u: AuthUser) => {
    setError(null);
    const resp = await fetch(`/api/admin/users/${u.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ authorized: !u.authorized }),
    });
    const data = (await resp.json()) as { error?: string };
    if (!resp.ok) {
      setError(data.error || 'Error actualizando permisos.');
      return;
    }
    await fetchUsers();
  };

  const handleDeleteUser = async (u: AuthUser) => {
    setError(null);
    const resp = await fetch(`/api/admin/users/${u.id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!resp.ok) {
      const data = (await resp.json()) as { error?: string };
      setError(data.error || 'No se pudo eliminar.');
      return;
    }
    await fetchUsers();
  };

  const handleSaveCredential = async (u: AuthUser) => {
    if (!editingPassValue || editingPassValue.length < 4) {
      setError('La nueva credencial debe tener al menos 4 caracteres.');
      return;
    }
    setError(null);
    const resp = await fetch(`/api/admin/users/${u.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ password: editingPassValue }),
    });
    const data = (await resp.json()) as { error?: string };
    if (!resp.ok) {
      setError(data.error || 'No se pudo actualizar la credencial.');
      return;
    }
    setEditingPassId(null);
    setEditingPassValue('');
    await fetchUsers();
  };

  const handleDownloadReport = async (format: 'pdf' | 'csv') => {
    setDownloadingReport(format);
    setError(null);
    try {
      const resp = await fetch(`/api/admin/users/report/${format}`, {
        headers: getAuthHeaders(),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || `Error descargando reporte ${format.toUpperCase()}`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Reporte_Clientes_Credenciales_${new Date().toISOString().slice(0, 10)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo descargar el reporte.');
    } finally {
      setDownloadingReport(null);
    }
  };

  const handleCopyCredentials = async (u: AuthUser) => {
    const text = `Usuario: ${u.username} | Contraseña: ${u.accessCredential || '(no registrada)'} | Estado: ${
      u.authorized ? 'Autorizado' : 'No autorizado'
    }`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(u.id);
      setTimeout(() => setCopiedId((prev) => (prev === u.id ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const clients = users.filter((u) => u.role === 'client');
  const authorizedClients = clients.filter((u) => u.authorized);
  const unauthorizedClients = clients.filter((u) => !u.authorized);

  const renderReportTable = (title: string, list: AuthUser[], isAuthorized: boolean) => (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
        <div className="flex items-center gap-2 text-xs font-semibold">
          {isAuthorized ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          ) : (
            <XCircle className="h-4 w-4 text-amber-400" />
          )}
          <span className={isAuthorized ? 'text-emerald-300' : 'text-amber-300'}>{title}</span>
          <span className="font-mono-tabular text-zinc-500">({list.length})</span>
        </div>
      </div>

      {list.length === 0 ? (
        <p className="py-3 text-xs text-zinc-500">No hay clientes en esta categoría.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-400">
                <th className="py-2 pr-3">Usuario</th>
                <th className="py-2 pr-3">Credencial / Clave</th>
                <th className="py-2 pr-3">Contacto</th>
                <th className="py-2 pr-3">Marca / Empresa</th>
                <th className="py-2 pr-3">Estado</th>
                <th className="py-2 text-right">Copiar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {list.map((u) => (
                <tr key={u.id} className="hover:bg-zinc-900/40">
                  <td className="font-mono-tabular py-2.5 pr-3 font-medium text-white">
                    {u.username}
                  </td>
                  <td className="font-mono-tabular py-2.5 pr-3 text-amber-300">
                    {showCredentials ? u.accessCredential || '(no registrada)' : '••••••••'}
                  </td>
                  <td className="py-2.5 pr-3 text-zinc-300">{u.displayName}</td>
                  <td className="py-2.5 pr-3 text-zinc-400">{u.company}</td>
                  <td className="py-2.5 pr-3">
                    <span className={isAuthorized ? 'text-emerald-400' : 'text-amber-400'}>
                      {isAuthorized ? 'Autorizado' : 'No autorizado'}
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleCopyCredentials(u)}
                      className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:border-amber-500/60 hover:text-amber-300"
                      title="Copiar usuario y credencial"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedId === u.id ? 'Copiado' : 'Copiar'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-800/80 pb-5">
        <div>
          <p className="text-xs font-medium tracking-wider text-amber-400 uppercase">
            Control de Acceso · Rol Administrador
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-white">
            Gestión de Clientes y Reporte de Credenciales
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Crea cuentas de cliente, aprueba o revoca accesos y descarga el reporte completo de clientes autorizados y no autorizados con sus credenciales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="font-mono-tabular mr-2 text-xs text-zinc-300">
            <span className="font-semibold text-emerald-400">{authorizedClients.length}</span> autorizados
            <span className="mx-1.5 text-zinc-600">·</span>
            <span className="font-semibold text-amber-400">{unauthorizedClients.length}</span> no autorizados
          </div>

          <button
            type="button"
            onClick={() => setShowCredentials((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-500 whitespace-nowrap shrink-0"
          >
            {showCredentials ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showCredentials ? 'Ocultar claves' : 'Mostrar claves'}
          </button>

          <button
            type="button"
            disabled={downloadingReport !== null}
            onClick={() => handleDownloadReport('csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-amber-500/60 hover:text-amber-300 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
            {downloadingReport === 'csv' ? 'Generando...' : 'Reporte CSV'}
          </button>

          <button
            type="button"
            disabled={downloadingReport !== null}
            onClick={() => handleDownloadReport('pdf')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5" />
            {downloadingReport === 'pdf' ? 'Generando PDF...' : 'Descargar Reporte PDF'}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
          <ShieldAlert className="h-4 w-4 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Create Client Form */}
        <form
          onSubmit={handleCreateClient}
          className="space-y-4 rounded-xl border border-zinc-800 bg-[#13161C] p-6 lg:col-span-4"
        >
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <UserPlus className="h-4 w-4 text-amber-400" />
            Alta Directa de Cliente
          </h2>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Usuario</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="ej. cliente_bistro"
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Contraseña / Credencial</label>
            <input
              type="text"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 4 caracteres"
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Nombre de contacto</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ej. Ana Gómez"
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Marca / Empresa</label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Ej. Café Central / Estudio Norte"
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full rounded-lg bg-amber-500 py-2.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:opacity-50"
          >
            {creating ? 'Creando...' : 'Crear y Autorizar Cliente'}
          </button>
        </form>

        {/* Right: Clients List */}
        <div className="rounded-xl border border-zinc-800 bg-[#13161C] p-6 lg:col-span-8">
          <h2 className="text-sm font-semibold text-white">Control de Cuentas Registradas</h2>

          {loading ? (
            <p className="mt-4 text-xs text-zinc-400">Cargando usuarios...</p>
          ) : (
            <div className="mt-4 divide-y divide-zinc-800/80">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">{u.displayName}</span>
                      <span className="text-zinc-500">·</span>
                      <span className="font-mono-tabular text-zinc-300">@{u.username}</span>
                      <span className="text-zinc-500">·</span>
                      <span className="font-mono-tabular text-amber-300">
                        Clave: {showCredentials ? u.accessCredential || '(no registrada)' : '••••••'}
                      </span>
                      <span className="text-zinc-500">·</span>
                      <span className="text-zinc-400">
                        {u.role === 'admin' ? 'Administrador' : u.company}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      {u.authorized ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Acceso autorizado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-400">
                          <XCircle className="h-3.5 w-3.5" />
                          Bloqueado / Pendiente de autorización
                        </span>
                      )}
                    </div>
                  </div>

                  {u.role === 'client' && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {editingPassId === u.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingPassValue}
                            onChange={(e) => setEditingPassValue(e.target.value)}
                            placeholder="Nueva clave"
                            className="w-28 rounded border border-amber-500/60 bg-zinc-950 px-2 py-1 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveCredential(u)}
                            className="rounded bg-amber-500 px-2 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-amber-400"
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPassId(null);
                              setEditingPassValue('');
                            }}
                            className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-200"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPassId(u.id);
                            setEditingPassValue(
                              u.accessCredential && u.accessCredential !== '(no registrada)'
                                ? u.accessCredential
                                : '',
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-300 hover:border-amber-500/60 hover:text-amber-300 whitespace-nowrap"
                          title="Asignar o actualizar credencial"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Clave
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleAuthorization(u)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          u.authorized
                            ? 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-rose-500/60 hover:text-rose-300'
                            : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {u.authorized ? 'Revocar Acceso' : 'Autorizar Acceso'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u)}
                        className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-400 hover:border-rose-500/50 hover:text-rose-400"
                        title="Eliminar cliente"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Categorized Client Credentials Report Section */}
      <div className="space-y-6 rounded-xl border border-zinc-800 bg-[#13161C] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Reporte Detallado de Clientes Autorizados y No Autorizados
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Listado consolidado con credenciales de acceso vigentes listo para auditoría o descarga.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={downloadingReport !== null}
              onClick={() => handleDownloadReport('pdf')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {renderReportTable('CLIENTES AUTORIZADOS', authorizedClients, true)}
          {renderReportTable('CLIENTES NO AUTORIZADOS / PENDIENTES', unauthorizedClients, false)}
        </div>
      </div>
    </div>
  );
};
