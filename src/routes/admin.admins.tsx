import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  createAdminAccount,
  deleteAdminAccount,
  isSuperAdmin,
  listAdminAccounts,
  updateAdminAccount,
  type Account,
} from "@/lib/demo-auth";
import { Plus, ShieldCheck, Trash2, KeyRound, Pencil } from "lucide-react";

export const Route = createFileRoute("/admin/admins")({
  head: () => ({ meta: [
    {"title": "Admins \u2014 Quantyra Admin"},
    {"name": "description", "content": "Admins for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Admins \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "Admins for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: AdminsPage,
});

function AdminsPage() {
  const [admins, setAdmins] = useState<Account[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [editForm, setEditForm] = useState({ name: "", email: "", password: "" });

  const refresh = () => setAdmins(listAdminAccounts());
  useEffect(refresh, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = createAdminAccount(form);
    if (!res.ok) { setError(res.error); return; }
    setForm({ name: "", email: "", password: "" });
    setError("");
    setOpen(false);
    setNotice(`Admin ${res.account.name} created.`);
    refresh();
  }

  function startEdit(a: Account) {
    setEditing(a);
    setError("");
    setEditForm({ name: a.name, email: a.email, password: "" });
  }

  function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const superAdmin = isSuperAdmin(editing.email);
    const res = updateAdminAccount(editing.email, {
      name: editForm.name,
      ...(superAdmin ? {} : { email: editForm.email }),
      ...(editForm.password ? { password: editForm.password } : {}),
    });
    if (!res.ok) { setError(res.error); return; }
    setEditing(null);
    setError("");
    setNotice("Admin account updated.");
    refresh();
  }

  function remove(a: Account) {
    if (isSuperAdmin(a.email)) return;
    if (!confirm(`Remove ${a.name}?`)) return;
    const res = deleteAdminAccount(a.email);
    if (!res.ok) { setError(res.error); return; }
    setNotice(`${a.name} removed.`);
    refresh();
  }

  return (
    <div className="space-y-4 max-w-7xl">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Admin Management</h1>
          <p className="text-muted-foreground text-sm">Real admin accounts with access to this console.</p>
        </div>
        <button onClick={() => { setOpen(true); setError(""); }} className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold hover:opacity-90">
          <Plus className="size-4" /> Add Admin
        </button>
      </div>

      {notice && <p className="text-sm text-primary">{notice}</p>}
      {error && !open && !editing && <p className="text-sm text-destructive">{error}</p>}

      <div className="rounded-xl bg-card border border-border admin-table-wrap">
        <table className="admin-table w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground uppercase tracking-wider bg-muted/50">
            <tr>
              <th className="p-4">Name</th>
              <th className="p-4">Email</th>
              <th className="p-4">Role</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {admins.map(a => {
              const superAdmin = isSuperAdmin(a.email);
              return (
                <tr key={a.email} className="hover:bg-muted/30">
                  <td data-label="Name" className="p-4 font-medium">{a.name}</td>
                  <td data-label="Email" className="p-4 text-muted-foreground">{a.email}</td>
                  <td data-label="Role" className="p-4">
                    <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded ${superAdmin ? "bg-primary/15 text-primary" : "bg-blue-500/15 text-blue-700 dark:text-blue-300"}`}>
                      {superAdmin && <ShieldCheck className="size-3.5" />}
                      {superAdmin ? "Super Admin" : "Admin"}
                    </span>
                  </td>
                  <td data-label="Actions" className="p-4 text-right">
                    <div className="inline-flex gap-2">
                      <button onClick={() => startEdit(a)} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 h-8 text-xs font-semibold hover:bg-muted">
                        {superAdmin ? <KeyRound className="size-3.5" /> : <Pencil className="size-3.5" />}
                        {superAdmin ? "Change password" : "Edit"}
                      </button>
                      <button
                        disabled={superAdmin}
                        title={superAdmin ? "The super admin account cannot be deleted" : "Remove admin"}
                        onClick={() => remove(a)}
                        className="inline-flex items-center justify-center size-8 rounded-md border border-border text-destructive hover:bg-destructive/10 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <form onClick={e => e.stopPropagation()} onSubmit={submit} className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-card rounded-xl border border-border p-6 space-y-4">
            <h2 className="text-lg font-bold">Add Admin</h2>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div>
              <label className="text-sm font-medium">Name</label>
              <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2" required />
            </div>
            <div>
              <label className="text-sm font-medium">Email</label>
              <input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2" required />
            </div>
            <div>
              <label className="text-sm font-medium">Password</label>
              <input type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2" required />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="rounded-md border border-border px-4 py-2 text-sm font-semibold">Cancel</button>
              <button type="submit" className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold">Create</button>
            </div>
          </form>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setEditing(null)}>
          <form onClick={e => e.stopPropagation()} onSubmit={saveEdit} className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-card rounded-xl border border-border p-6 space-y-4">
            <h2 className="text-lg font-bold">{isSuperAdmin(editing.email) ? "Super Admin" : "Edit Admin"}</h2>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div>
              <label className="text-sm font-medium">Name</label>
              <input value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2" required />
            </div>
            <div>
              <label className="text-sm font-medium">Email</label>
              <input
                value={editForm.email}
                onChange={e => setEditForm({ ...editForm, email: e.target.value })}
                disabled={isSuperAdmin(editing.email)}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 disabled:opacity-60"
              />
              {isSuperAdmin(editing.email) && <p className="mt-1 text-xs text-muted-foreground">The super admin email is locked and cannot be changed.</p>}
            </div>
            <div>
              <label className="text-sm font-medium">New password</label>
              <input type="password" value={editForm.password} onChange={e => setEditForm({ ...editForm, password: e.target.value })} placeholder="Leave blank to keep current" className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded-md border border-border px-4 py-2 text-sm font-semibold">Cancel</button>
              <button type="submit" className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold">Save changes</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
