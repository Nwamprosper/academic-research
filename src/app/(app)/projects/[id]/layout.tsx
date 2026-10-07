import { IntegrityReminder } from "@/components/integrity-reminder";

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <IntegrityReminder />
      {children}
    </>
  );
}
