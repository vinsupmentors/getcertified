// Small hand-drawn outline icon set — replaces emoji glyphs across the app so
// the UI looks consistent across platforms (emoji render differently, and in
// color, depending on OS/browser) instead of matching the rest of the design.
// Every icon takes a `className` for sizing/color (uses currentColor by
// default) and renders as an inline SVG, so no extra dependency or network
// request is needed.

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

export function IconCamera({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <path d="M4 8a2 2 0 0 1 2-2h1.2a1 1 0 0 0 .86-.5l.9-1.5a1 1 0 0 1 .86-.5h4.48a1 1 0 0 1 .86.5l.9 1.5a1 1 0 0 0 .86.5H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

export function IconNotes({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <path d="M8 3h6l4 4v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
      <path d="M14 3v4a1 1 0 0 0 1 1h4" />
      <path d="M9 13h6M9 17h6M9 9h2" />
    </svg>
  );
}

export function IconLaptop({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <rect x="4" y="4.5" width="16" height="10" rx="1.2" />
      <path d="M2.5 19.5h19l-1.6-3.3a1 1 0 0 0-.9-.57H5a1 1 0 0 0-.9.57z" />
    </svg>
  );
}

export function IconLock({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="1.6" />
      <path d="M7.5 10.5V7a4.5 4.5 0 0 1 9 0v3.5" />
    </svg>
  );
}

export function IconCheck({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <path d="M5 13l4.5 4.5L19 7" />
    </svg>
  );
}

export function IconCross({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function IconFlag({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <path d="M6 4v16" />
      <path d="M6 5h9.5a1 1 0 0 1 .8 1.6l-2.1 2.9 2.1 2.9a1 1 0 0 1-.8 1.6H6z" />
    </svg>
  );
}

export function IconArrowLeft({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  );
}

export function IconArrowRight({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

export function IconPrinter({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <path d="M6 9V4.5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1V9" />
      <rect x="3.5" y="9" width="17" height="8" rx="1.4" />
      <path d="M6.5 14.5h11V21a.8.8 0 0 1-.8.8H7.3a.8.8 0 0 1-.8-.8z" />
    </svg>
  );
}

export function IconDownload({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <path d="M12 3.5v11.5M7.5 11l4.5 4.5L16.5 11" />
      <path d="M4.5 17.5v2a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

export function IconUsers({ className = 'w-5 h-5' }) {
  return (
    <svg className={className} {...base}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
      <path d="M15.5 5.2a3 3 0 0 1 0 5.8" />
      <path d="M16.5 14.6c2.7.4 4.5 2.4 4.5 5.4" />
    </svg>
  );
}

export function IconChart({ className = 'w-5 h-5' }) {
  return (
    <svg className={className} {...base}>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  );
}

export function IconWarning({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <path d="M12 3.5 21.5 20h-19z" />
      <path d="M12 9.5v4.2" />
      <circle cx="12" cy="16.8" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconPhoneOff({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg className={className} {...base}>
      <rect x="7" y="2.5" width="10" height="19" rx="1.8" />
      <path d="M10.5 18h3" />
      <path d="M3 3l18 18" />
    </svg>
  );
}

export function IconMic({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg className={className} {...base}>
      <rect x="9" y="2.5" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5V21M8.5 21h7" />
    </svg>
  );
}

export function IconParty({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} {...base}>
      <path d="M4 20l2.2-9.5L18 4l-3.5 11.8z" />
      <path d="M8 8.5l7.5 7.5" />
      <path d="M19 2.5v2M22 5.5h-2M16 2l.8 1.8" />
    </svg>
  );
}
