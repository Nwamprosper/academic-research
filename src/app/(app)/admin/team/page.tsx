import { AdminFlash, type AdminSearchParams } from "@/components/admin/flash";
import { PageHeader, Panel } from "@/components/admin/kit";
import { Button, Input } from "@/components/ui";
import { changeStaffRoleAction, inviteStaffAction, revokeStaffAction } from "@/lib/actions/admin-team";
import { requireAdmin } from "@/lib/admin/access";
import { STAFF_ROLES } from "@/lib/admin/permissions";
import { db } from "@/lib/db";

const selectClass = "h-10 rounded-lg border border-line bg-surface px-2 text-sm text-ink";

function RoleSelect({ value }: { value?: string }) {
  return (
    <select name="role" defaultValue={value ?? "viewer"} aria-label="Role" className={selectClass}>
      {STAFF_ROLES.map((r) => (
        <option key={r} value={r}>
          {r}
        </option>
      ))}
    </select>
  );
}

export default async function AdminTeamPage({ searchParams }: { searchParams: AdminSearchParams }) {
  await requireAdmin({ permission: "team" });
  const { msg, error } = await searchParams;
  const staff = await db.adminStaff.findMany({ orderBy: { createdAt: "asc" } });
  return (
    <>
      <PageHeader title="Team" body="Invite staff by email. Each person signs in with their own account and authenticator. Only the Super Admin sees this page." />
      <AdminFlash msg={msg} error={error} />
      <Panel title="Invite staff">
        <form action={inviteStaffAction} className="flex flex-wrap items-center gap-2">
          <Input name="email" type="email" required placeholder="name@example.com" aria-label="Email" className="min-w-0 flex-1" />
          <RoleSelect />
          <Button type="submit">Invite</Button>
        </form>
        <p className="mt-2 text-xs text-faint">support: tickets and users. finance: money actions. viewer: read only.</p>
      </Panel>
      <Panel title="Members" className="mt-4">
        {staff.length === 0 && <p className="text-sm text-faint">No staff yet.</p>}
        <ul className="divide-y divide-line">
          {staff.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 py-3">
              <span className="min-w-0 flex-1 truncate text-sm text-ink">
                {s.email} {s.revokedAt && <em className="text-faint">(revoked)</em>}
              </span>
              {!s.revokedAt && (
                <>
                  <form action={changeStaffRoleAction} className="flex items-center gap-2">
                    <input type="hidden" name="email" value={s.email} />
                    <RoleSelect value={s.role} />
                    <Button type="submit" variant="secondary">Save</Button>
                  </form>
                  <form action={revokeStaffAction}>
                    <input type="hidden" name="email" value={s.email} />
                    <Button type="submit" variant="secondary">Revoke</Button>
                  </form>
                </>
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
