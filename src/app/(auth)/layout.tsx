import { connection } from "next/server";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth-layout";
import { DisplayMenu } from "@/components/display-menu";
import { Logo } from "@/components/logo";
import { ScientistsShowcase } from "@/components/scientists-showcase";
import { ThemeToggle } from "@/components/theme-toggle";

function newSeed() {
  return Math.floor(Math.random() * 2 ** 31);
}

/** A new seed per request, so each visit shows a different order (identical on server and client). */
async function Showcase() {
  await connection();
  return <ScientistsShowcase seed={newSeed()} />;
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <div className="flex w-full flex-col md:w-1/2 lg:w-[46%] lg:max-w-2xl">
        <header className="hidden h-16 items-center justify-between px-6 sm:px-10 md:flex">
          <Logo />
          <div className="flex items-center gap-2">
            <DisplayMenu />
            <ThemeToggle />
          </div>
        </header>
        <main className="flex flex-1 items-start justify-center px-4 pb-10 pt-6 sm:items-center sm:px-10 sm:pt-0">
          <AuthCard>{children}</AuthCard>
        </main>
      </div>
      <Suspense fallback={<div className="hidden h-dvh flex-1 border-l border-line bg-sunken/60 md:block" />}>
        <Showcase />
      </Suspense>
    </div>
  );
}
