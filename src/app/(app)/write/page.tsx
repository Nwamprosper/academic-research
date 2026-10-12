import { WriteStart } from "@/components/write-start";
import { PageHeader } from "@/components/ui/page-header";
import { getPlanConfig } from "@/lib/billing/config";
import { lockedWorkTypes } from "@/lib/billing/locks";
import { WRITE_COPY } from "@/lib/copy/write";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: WRITE_COPY.title };

export default async function WritePage() {
  const user = await getCurrentUser();
  const plan = user ? await getPlanConfig(user.plan) : null;
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <PageHeader title={WRITE_COPY.title} subtitle={WRITE_COPY.subtitle} />
      <WriteStart lockedTypes={plan ? lockedWorkTypes(plan) : []} />
    </div>
  );
}
