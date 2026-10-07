import { useId, type SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const PlusIcon = (p: IconProps) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>;
export const CheckIcon = (p: IconProps) => <Icon {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></Icon>;
export const XIcon = (p: IconProps) => <Icon {...p}><path d="M6 6l12 12M18 6 6 18" /></Icon>;
export const ArrowRightIcon = (p: IconProps) => <Icon {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Icon>;
export const ArrowLeftIcon = (p: IconProps) => <Icon {...p}><path d="M19 12H5M11 18l-6-6 6-6" /></Icon>;
export const SearchIcon = (p: IconProps) => <Icon {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></Icon>;
export const SunIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
  </Icon>
);
export const MoonIcon = (p: IconProps) => <Icon {...p}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></Icon>;
export const PanelLeftIcon = (p: IconProps) => <Icon {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M9.5 4.5v15" /></Icon>;
export const MenuIcon = (p: IconProps) => <Icon {...p}><path d="M4 7h16M4 12h16M4 17h16" /></Icon>;
export const HomeIcon = (p: IconProps) => <Icon {...p}><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1Z" /></Icon>;
export const UserIcon = (p: IconProps) => <Icon {...p}><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c1.2-3.2 3.9-5 7-5s5.8 1.8 7 5" /></Icon>;
export const LogOutIcon = (p: IconProps) => <Icon {...p}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" /></Icon>;
export const ClockIcon = (p: IconProps) => <Icon {...p}><circle cx="12" cy="12" r="8" /><path d="M12 8v4l2.5 2" /></Icon>;
export const MoreIcon = (p: IconProps) => <Icon {...p}><circle cx="6" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18" cy="12" r="1" /></Icon>;
export const ChevronDownIcon = (p: IconProps) => <Icon {...p}><path d="m6 9 6 6 6-6" /></Icon>;
export const ExternalIcon = (p: IconProps) => <Icon {...p}><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></Icon>;
export const BookmarkIcon = (p: IconProps) => <Icon {...p}><path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1Z" /></Icon>;
export const CameraIcon = (p: IconProps) => <Icon {...p}><path d="M4.5 8A1.5 1.5 0 0 1 6 6.5h2l1.5-2h5l1.5 2h2A1.5 1.5 0 0 1 19.5 8v10a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18Z" /><circle cx="12" cy="12.5" r="3.5" /></Icon>;
export const PencilIcon = (p: IconProps) => <Icon {...p}><path d="M4.5 19.5 5.5 15 15.5 5a2.1 2.1 0 0 1 3 3l-10 10ZM13.5 7l3 3" /></Icon>;
export const CopyIcon = (p: IconProps) => <Icon {...p}><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></Icon>;
export const FileTextIcon = (p: IconProps) => <Icon {...p}><path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8Z" /><path d="M14 3.5V8h4.5M9 12.5h6M9 16h6" /></Icon>;
export const AlertIcon = (p: IconProps) => <Icon {...p}><path d="M12 4 2.8 19.5h18.4Z" /><path d="M12 10v4M12 17h.01" /></Icon>;
export const SparkleIcon = (p: IconProps) => <Icon {...p}><path d="M12 3.5 13.8 9l5.7 1.9-5.7 1.9L12 18.5l-1.8-5.7-5.7-1.9L10.2 9Z" /></Icon>;
export const EyeIcon = (p: IconProps) => <Icon {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></Icon>;
export const EyeOffIcon = (p: IconProps) => <Icon {...p}><path d="M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.6 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.8-1.4M10 10.1a2.8 2.8 0 0 0 3.9 3.9M3.5 3.5l17 17" /></Icon>;
export const TrendingIcon = (p: IconProps) => <Icon {...p}><path d="m3.5 17 6-6 4 4 7-7.5M15 7.5h5.5V13" /></Icon>;
export const ChevronLeftIcon = (p: IconProps) => <Icon {...p}><path d="m15 6-6 6 6 6" /></Icon>;
export const ChevronRightIcon = (p: IconProps) => <Icon {...p}><path d="m9 6 6 6-6 6" /></Icon>;
export const PauseIcon = (p: IconProps) => <Icon {...p}><path d="M9 6v12M15 6v12" /></Icon>;
export const PlayIcon = (p: IconProps) => <Icon {...p}><path d="M8 5.5v13l10-6.5Z" /></Icon>;
export const GlobeIcon = (p: IconProps) => <Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5s1.2-6.1 3.5-8.5Z" /></Icon>;
export const BookOpenIcon = (p: IconProps) => <Icon {...p}><path d="M12 6.5C10 5 7.3 4.5 3.5 5v13c3.8-.5 6.5 0 8.5 1.5 2-1.5 4.7-2 8.5-1.5V5c-3.8-.5-6.5 0-8.5 1.5ZM12 6.5v13" /></Icon>;
export const BellIcon = (p: IconProps) => <Icon {...p}><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15ZM10 20.5a2.2 2.2 0 0 0 4 0" /></Icon>;
export const BarChartIcon = (p: IconProps) => <Icon {...p}><path d="M5 20V11M10 20V5M15 20v-7M20 20V9M3.5 20.5h17" /></Icon>;
export const CompassIcon = (p: IconProps) => <Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2 5-5 2 2-5Z" /></Icon>;
export const PresentationIcon = (p: IconProps) => <Icon {...p}><rect x="3.5" y="4.5" width="17" height="11" rx="1.5" /><path d="M12 15.5v3M8.5 20.5l3.5-2 3.5 2M8 12l2.5-2.5 2 2L16 8" /></Icon>;
export const BriefcaseIcon = (p: IconProps) => <Icon {...p}><rect x="3.5" y="7.5" width="17" height="12" rx="2" /><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5M3.5 12.5h17" /></Icon>;
export const TypeIcon = (p: IconProps) => <Icon {...p}><path d="M4 19 9 5l5 14M5.8 14.5h6.4M15.5 19l3-8 3 8M16.4 16.8h4.2" /></Icon>;
/** A gold coin (gradient face, darker rim, soft highlight); colours come from the --coin-* tokens. */
export function CoinIcon(props: IconProps) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <defs>
        <linearGradient id={`${id}-face`} x1="0.2" y1="0.1" x2="0.8" y2="0.95">
          <stop offset="0" stopColor="var(--coin-gold)" />
          <stop offset="1" stopColor="var(--coin-gold-deep)" />
        </linearGradient>
        <linearGradient id={`${id}-inner`} x1="0.8" y1="0.9" x2="0.2" y2="0.1">
          <stop offset="0" stopColor="var(--coin-gold)" />
          <stop offset="1" stopColor="var(--coin-gold-deep)" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="10" fill={`url(#${id}-face)`} stroke="var(--coin-rim)" strokeWidth="1.4" />
      <circle cx="12" cy="12" r="6.6" fill={`url(#${id}-inner)`} stroke="var(--coin-rim)" strokeWidth="0.9" strokeOpacity="0.7" />
      <path d="M6.4 9.2A6.3 6.3 0 0 1 10.6 5.4" fill="none" stroke="var(--coin-highlight)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
export const MailIcon = (p: IconProps) => <Icon {...p}><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="m4 7 8 6 8-6" /></Icon>;
export const LockIcon = (p: IconProps) => <Icon {...p}><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" /></Icon>;
export const UsersIcon = (p: IconProps) => <Icon {...p}><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19c.9-2.9 3-4.5 5.5-4.5s4.6 1.6 5.5 4.5M15.5 5.8a3 3 0 0 1 0 5.4M17.5 14.8c1.4.6 2.4 2 3 4.2" /></Icon>;
export const ShieldIcon = (p: IconProps) => <Icon {...p}><path d="M12 3.5 5 6.5v5c0 4.3 2.9 7.7 7 9 4.1-1.3 7-4.7 7-9v-5Z" /></Icon>;
export const UploadIcon = (p: IconProps) => <Icon {...p}><path d="M12 15.5V4.5M7.5 9 12 4.5 16.5 9M5 15v3a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18v-3" /></Icon>;
export const DownloadIcon = (p: IconProps) => <Icon {...p}><path d="M12 4.5v11M7.5 11l4.5 4.5 4.5-4.5M5 15v3a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18v-3" /></Icon>;
export const HelpCircleIcon = (p: IconProps) => <Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.5a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6M12 17h.01" /></Icon>;
export const ChatIcon = (p: IconProps) => <Icon {...p}><path d="M4.5 6.5A2 2 0 0 1 6.5 4.5h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4.5 3.5V16.5h-1v-10Z" /></Icon>;
export const SendIcon = (p: IconProps) => <Icon {...p}><path d="M4.5 12 20 4.5 15.5 20l-3-6.5Z" /><path d="m12.5 13.5 7.5-9" /></Icon>;
export const ThumbUpIcon = (p: IconProps) => <Icon {...p}><path d="M7.5 10.5v9h-3v-9h3Z" /><path d="M7.5 10.5 11 4a2 2 0 0 1 2.9 2.2l-.7 3.3h5.1a2 2 0 0 1 2 2.3l-1.1 6.3a2 2 0 0 1-2 1.7H7.5" /></Icon>;
export const ThumbDownIcon = (p: IconProps) => <Icon {...p}><path d="M7.5 13.5v-9h-3v9h3Z" /><path d="M7.5 13.5 11 20a2 2 0 0 0 2.9-2.2l-.7-3.3h5.1a2 2 0 0 0 2-2.3l-1.1-6.3a2 2 0 0 0-2-1.7H7.5" /></Icon>;
export const SlidersIcon = (p: IconProps) => <Icon {...p}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></Icon>;

export function GoogleIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}