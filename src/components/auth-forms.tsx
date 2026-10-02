"use client";

import Link from "next/link";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type FormEvent,
} from "react";
import {
  forgotPasswordAction,
  loginAction,
  registerAction,
  resetPasswordAction,
  socialSignInAction,
} from "@/lib/actions/auth";
import { initialFormState } from "@/lib/actions/state";
import { OAUTH_PROVIDERS, type OAuthProviderId } from "@/lib/oauth-providers";
import { CheckIcon, EyeIcon, EyeOffIcon, FacebookIcon, GoogleIcon, XLogoIcon } from "./icons";
import { SubmitButton } from "./submit-button";
import { buttonClass, FormMessage, Input, Label } from "./ui";

const PROVIDER_ICONS: Record<OAuthProviderId, React.ReactNode> = {
  google: <GoogleIcon className="size-4" />,
  facebook: <FacebookIcon className="size-4" />,
  twitter: <XLogoIcon className="size-3.5" />,
};

export function SocialButtons({
  available,
  callbackUrl,
}: {
  available: Record<OAuthProviderId, boolean>;
  callbackUrl?: string;
}) {
  const [state, action, pending] = useActionState(socialSignInAction, initialFormState);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="callbackUrl" value={callbackUrl ?? "/"} />
      {OAUTH_PROVIDERS.map((provider) => {
        const configured = available[provider.id];
        return (
          <button
            key={provider.id}
            type={configured ? "submit" : "button"}
            name="provider"
            value={provider.id}
            disabled={pending}
            onClick={() =>
              setNotice(configured ? null : `${provider.label} sign-in isn't set up yet. Use email for now.`)
            }
            className={buttonClass("secondary", "md", "w-full font-medium")}
          >
            {PROVIDER_ICONS[provider.id]}
            Continue with {provider.label}
          </button>
        );
      })}
      {(notice || state.error) && (
        <p role="status" className="animate-fade-up rounded-lg bg-sunken px-3.5 py-2.5 text-center text-xs text-muted">
          {notice ?? state.error}
        </p>
      )}
    </form>
  );
}

export function EmailDivider() {
  return (
    <div className="my-6 flex items-center gap-3 text-[0.6875rem] text-faint">
      <span className="h-px flex-1 bg-line" />
      or use email
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

export function RegisterForm() {
  const [state, action] = useActionState(registerAction, initialFormState);
  return (
    <form action={action} className="space-y-4">
      <FormMessage error={state.error} />
      <div>
        <Label htmlFor="name">Full name</Label>
        <Input id="name" name="name" autoComplete="name" placeholder="Maya Okafor" required />
      </div>
      <div>
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          placeholder="you@university.edu"
          required
        />
      </div>
      <div>
        <Label htmlFor="password">Password</Label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          minLength={8}
          placeholder="At least 8 characters"
          required
        />
      </div>
      <SubmitButton className="mt-2 w-full" size="lg" pendingText="Creating account…">Create account</SubmitButton>
    </form>
  );
}

/** Password field with an in-field show/hide toggle. Stays a real password input for password managers. */
function PasswordInput(props: Omit<ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className="pr-11" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        aria-controls={props.id}
        title={visible ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-1 my-auto grid size-8 place-items-center rounded-md text-faint transition-colors hover:bg-sunken hover:text-ink"
      >
        {visible ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
      </button>
    </div>
  );
}

const REMEMBERED_EMAIL_KEY = "rememberedEmail";

const noopSubscribe = () => () => {};

function readRememberedEmail() {
  try {
    return localStorage.getItem(REMEMBERED_EMAIL_KEY);
  } catch {
    return null;
  }
}

export function LoginForm({ callbackUrl, notice }: { callbackUrl?: string; notice?: string }) {
  const [state, action] = useActionState(loginAction, initialFormState);
  // null on the server, so the first client render matches; the stored value applies right after hydration.
  const savedEmail = useSyncExternalStore(noopSubscribe, readRememberedEmail, () => null);
  const [rememberChoice, setRemember] = useState<boolean | null>(null);
  const remember = rememberChoice ?? savedEmail !== null;
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (savedEmail && emailRef.current && !emailRef.current.value) emailRef.current.value = savedEmail;
  }, [savedEmail]);

  function rememberEmail(e: FormEvent<HTMLFormElement>) {
    const email = new FormData(e.currentTarget).get("email");
    try {
      if (remember && typeof email === "string" && email.trim()) {
        localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim());
      } else {
        localStorage.removeItem(REMEMBERED_EMAIL_KEY);
      }
    } catch {}
  }

  return (
    <form action={action} onSubmit={rememberEmail} className="space-y-4">
      <FormMessage error={state.error} message={state.error ? undefined : notice} />
      <input type="hidden" name="callbackUrl" value={callbackUrl ?? "/"} />
      <div>
        <Label htmlFor="email">Email</Label>
        <Input
          ref={emailRef}
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          placeholder="you@university.edu"
          required
        />
      </div>
      <div>
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link href="/forgot-password" className="mb-1.5 text-xs font-semibold text-accent-ink hover:underline">
            Forgot password?
          </Link>
        </div>
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
      </div>
      <RememberMe checked={remember} onChange={setRemember} />
      <SubmitButton className="w-full" size="lg" pendingText="Signing in…">Sign in</SubmitButton>
    </form>
  );
}

function RememberMe({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="group flex cursor-pointer items-start gap-3 rounded-lg py-0.5 select-none">
      <input
        type="checkbox"
        name="remember"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-[0.3rem] border border-line-strong bg-surface text-white transition-colors group-hover:border-faint peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:ring-4 peer-focus-visible:ring-accent/20 [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100"
      >
        <CheckIcon className="size-3 transition-opacity" strokeWidth={3} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium leading-5 text-ink">Remember me</span>
        <span className="block text-xs text-muted">
          {checked ? "Stay signed in for 30 days and keep your email on this device." : "Sign out when you close the browser."}
        </span>
      </span>
    </label>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(forgotPasswordAction, initialFormState);
  return (
    <form action={action} className="space-y-4">
      <FormMessage error={state.error} message={state.message} />
      {state.devResetUrl && (
        <div className="rounded-lg border border-dashed border-paywall/40 bg-paywall-bg px-3.5 py-2.5 text-sm text-paywall">
          <p className="font-semibold">Development only: email is not configured.</p>
          <a href={state.devResetUrl} className="mt-1 block break-all underline">
            {state.devResetUrl}
          </a>
        </div>
      )}
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@university.edu" required />
      </div>
      <SubmitButton className="w-full" size="lg" pendingText="Sending…">Send reset link</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, initialFormState);
  return (
    <form action={action} className="space-y-4">
      <FormMessage error={state.error} />
      <input type="hidden" name="token" value={token} />
      <div>
        <Label htmlFor="password">New password</Label>
        <PasswordInput id="password" name="password" autoComplete="new-password" minLength={8} required />
      </div>
      <div>
        <Label htmlFor="confirmPassword">Confirm new password</Label>
        <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" minLength={8} required />
      </div>
      <SubmitButton className="w-full" size="lg" pendingText="Saving…">Set new password</SubmitButton>
    </form>
  );
}
