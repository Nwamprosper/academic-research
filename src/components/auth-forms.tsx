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
import { AUTH_COPY } from "@/lib/copy";
import { LEGAL_COPY } from "@/lib/copy/legal";
import { OAUTH_PROVIDERS, type OAuthProviderId } from "@/lib/oauth-providers";
import { CheckIcon, EyeIcon, EyeOffIcon, GoogleIcon } from "./icons";
import { LegalSheetLink } from "./legal-sheet-link";
import { Loader } from "./loader";
import { SubmitButton } from "./submit-button";
import { cx, FormMessage, Input, Label } from "./ui";

const PROVIDER_ICONS: Record<OAuthProviderId, React.ReactNode> = {
  google: <GoogleIcon className="size-[1.125rem]" />,
};

/** Large sign-in fields; the label stays for screen readers and the placeholder shows what to type. */
const authField =
  "h-13 w-full rounded-xl border border-line bg-sunken/40 px-4 text-[0.9375rem] text-ink placeholder:text-faint transition-colors hover:border-line-strong focus:border-accent focus:bg-surface focus:outline-none focus:ring-4 focus:ring-accent/15";

const linkRow = "mt-5 flex items-center justify-between gap-3 text-sm";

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
    <form action={action} className="space-y-3">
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
            aria-busy={pending}
            onClick={() => setNotice(configured ? null : AUTH_COPY.providerUnavailable(provider.label))}
            className="flex h-11 w-full items-center justify-center gap-3 rounded-xl text-[0.9375rem] font-medium text-ink transition hover:bg-sunken active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-wait disabled:opacity-80 motion-reduce:active:scale-100"
          >
            {pending ? <Loader silent className="size-4" /> : PROVIDER_ICONS[provider.id]}
            <span aria-live="polite">{pending ? AUTH_COPY.connecting(provider.label) : AUTH_COPY.continueWith(provider.label)}</span>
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

export function RegisterForm() {
  const [state, action] = useActionState(registerAction, initialFormState);
  const [consent, setConsent] = useState(false);
  return (
    <form action={action} className="space-y-3.5">
      <FormMessage error={state.error} />
      <div>
        <label htmlFor="name" className="sr-only">
          {AUTH_COPY.namePlaceholder}
        </label>
        <input id="name" name="name" autoComplete="name" placeholder={AUTH_COPY.namePlaceholder} required className={authField} />
      </div>
      <div>
        <label htmlFor="email" className="sr-only">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          placeholder={AUTH_COPY.emailPlaceholder}
          required
          className={authField}
        />
      </div>
      <div>
        <label htmlFor="password" className="sr-only">
          Password
        </label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          minLength={8}
          placeholder={AUTH_COPY.newPasswordPlaceholder}
          required
          className={authField}
        />
      </div>
      <div className="rounded-xl border border-line bg-sunken px-3.5 py-3">
        <p className="text-xs font-bold text-ink">{LEGAL_COPY.summaryTitle}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">{LEGAL_COPY.signup.summary}</p>
      </div>
      <label className="flex items-start gap-2.5 text-sm text-ink">
        <input
          type="checkbox"
          name="consent"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          required
          className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
        />
        <span>
          {LEGAL_COPY.signup.consentBefore}
          <LegalSheetLink type="terms">{LEGAL_COPY.signup.terms}</LegalSheetLink>
          {LEGAL_COPY.signup.and}
          <LegalSheetLink type="privacy">{LEGAL_COPY.signup.privacy}</LegalSheetLink>
        </span>
      </label>
      <label className="flex items-start gap-2.5 text-sm text-muted">
        <input type="checkbox" name="marketing" className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" />
        <span>{LEGAL_COPY.signup.marketing}</span>
      </label>
      <div className="pt-1.5">
        <SubmitButton variant="inverse" size="xl" className="w-full" pendingText={AUTH_COPY.creatingAccount} disabled={!consent}>
          {AUTH_COPY.createAccountLink}
        </SubmitButton>
      </div>
      <p className={cx(linkRow, "justify-center text-muted")}>
        <span>
          {AUTH_COPY.haveAccount}{" "}
          <Link href="/login" className="font-semibold text-accent-ink hover:underline">
            {AUTH_COPY.signIn}
          </Link>
        </span>
      </p>
    </form>
  );
}

/** Password field with an in-field show/hide toggle. Stays a real password input for password managers. */
function PasswordInput({ className, ...props }: Omit<ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      {className ? (
        <input {...props} type={visible ? "text" : "password"} className={cx(className, "pr-12")} />
      ) : (
        <Input {...props} type={visible ? "text" : "password"} className="pr-11" />
      )}
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        aria-controls={props.id}
        title={visible ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-1.5 my-auto grid size-9 place-items-center rounded-lg text-faint transition-colors hover:bg-sunken hover:text-ink"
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
    <form action={action} onSubmit={rememberEmail} className="space-y-3.5">
      <FormMessage error={state.error} message={state.error ? undefined : notice} />
      <input type="hidden" name="callbackUrl" value={callbackUrl ?? "/"} />
      <div>
        <label htmlFor="email" className="sr-only">
          Email
        </label>
        <input
          ref={emailRef}
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          placeholder={AUTH_COPY.emailPlaceholder}
          required
          className={authField}
        />
      </div>
      <div>
        <label htmlFor="password" className="sr-only">
          Password
        </label>
        <PasswordInput id="password" name="password" autoComplete="current-password" placeholder={AUTH_COPY.passwordPlaceholder} required className={authField} />
      </div>
      <RememberMe checked={remember} onChange={setRemember} />
      <div className="pt-1.5">
        <SubmitButton variant="inverse" size="xl" className="w-full" pendingText={AUTH_COPY.signingIn}>
          {AUTH_COPY.signIn}
        </SubmitButton>
      </div>
      <div className={linkRow}>
        <Link href="/forgot-password" className="text-ink/80 hover:text-ink hover:underline">
          {AUTH_COPY.forgotLink}
        </Link>
        <Link href="/register" className="font-medium text-accent-ink hover:underline">
          {AUTH_COPY.createAccountLink}
        </Link>
      </div>
    </form>
  );
}

function RememberMe({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="group flex cursor-pointer items-center gap-3 rounded-lg py-1 select-none" title={checked ? AUTH_COPY.rememberOn : AUTH_COPY.rememberOff}>
      <input type="checkbox" name="remember" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden="true"
        className="grid size-6 shrink-0 place-items-center rounded-md border border-line-strong bg-surface text-canvas transition-colors group-hover:border-faint peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:ring-4 peer-focus-visible:ring-accent/20 [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100"
      >
        <CheckIcon className="size-4 transition-opacity" strokeWidth={3} />
      </span>
      <span className="text-[0.9375rem] text-ink">{AUTH_COPY.rememberMe}</span>
      <span className="sr-only">. {checked ? AUTH_COPY.rememberOn : AUTH_COPY.rememberOff}</span>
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
      <SubmitButton className="w-full" size="lg" pendingText={AUTH_COPY.sending}>{AUTH_COPY.sendReset}</SubmitButton>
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
      <SubmitButton className="w-full" size="lg" pendingText={AUTH_COPY.saving}>{AUTH_COPY.setPassword}</SubmitButton>
    </form>
  );
}
