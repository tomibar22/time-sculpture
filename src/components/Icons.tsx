const base = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export const UndoIcon = () => (
  <svg {...base}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);
export const RedoIcon = () => (
  <svg {...base}>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </svg>
);
export const PlayIcon = () => (
  <svg {...base} fill="currentColor" stroke="none">
    <path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z" />
  </svg>
);
export const StopIcon = () => (
  <svg {...base} fill="currentColor" stroke="none">
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </svg>
);
export const MenuIcon = () => (
  <svg {...base}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);
export const ThemeIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" />
  </svg>
);
export const ChevronIcon = () => (
  <svg {...base}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);
export const FitIcon = () => (
  <svg {...base}>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </svg>
);
/** A strip of tiles with arrows at both ends: the score on one line that scrolls sideways. */
export const LineViewIcon = () => (
  <svg {...base}>
    <rect x="6" y="8.5" width="12" height="7" rx="1.5" />
    <path d="M10 8.5v7M14 8.5v7" />
    <path d="M4 9.5 1.5 12 4 14.5M20 9.5l2.5 2.5-2.5 2.5" />
  </svg>
);
/** Layers of tiles: three rows of tiles, the middle one in focus. */
export const LayersIcon = () => (
  <svg {...base}>
    <path d="M4 6h5M12 6h8" strokeWidth="1.6" opacity="0.55" />
    <rect x="3.5" y="9.5" width="17" height="5" rx="1.5" />
    <path d="M11 9.5v5" />
    <path d="M4 18h3M10 18h4M17 18h3" strokeWidth="1.6" opacity="0.55" />
  </svg>
);
/** A speaker; crossed out when what it is for is not heard. */
export const SpeakerIcon = ({ off = false }: { off?: boolean }) => (
  <svg {...base}>
    <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
    {off ? (
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
    ) : (
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    )}
  </svg>
);
/** A playhead with the music moving past it: the score follows what plays. */
export const FollowIcon = () => (
  <svg {...base}>
    <path d="M15 7v13" />
    <path d="M12 4h6l-3 3.2z" fill="currentColor" />
    <path d="M3 11h8M5.5 15h5.5" />
  </svg>
);
/** Three brackets under a line: the outline of the statements. */
export const OutlineIcon = () => (
  <svg {...base}>
    <path d="M3 7h18" />
    <path d="M3 12v4h5v-4M10 12v4h5v-4M17 12v4h4v-4" />
  </svg>
);
/** A beamed pair of notes: the notes above the tiles (the notation layer). */
export const NotesIcon = () => (
  <svg {...base}>
    <ellipse cx="7" cy="17" rx="2.6" ry="2" fill="currentColor" />
    <ellipse cx="17" cy="15" rx="2.6" ry="2" fill="currentColor" />
    <path d="M9.4 17V6l10-2v11" />
    <path d="M9.4 9l10-2" />
  </svg>
);
/** Five lines and a note on them: the melody's staff. */
export const StaffIcon = () => (
  <svg {...base}>
    <path d="M3 6h18M3 9.5h18M3 13h18M3 16.5h18M3 20h18" strokeWidth="1" />
    <ellipse
      cx="13"
      cy="14.8"
      rx="2.4"
      ry="1.8"
      fill="currentColor"
      transform="rotate(-20 13 14.8)"
    />
    <path d="M15.2 14.4V4.5" />
  </svg>
);
/** A screen on a stand: the stage (a clean view for filming). */
export const StageIcon = () => (
  <svg {...base}>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M12 16v4M8 20h8" />
    <path d="m10 8 4 2-4 2Z" fill="currentColor" />
  </svg>
);
export const CloseIcon = () => (
  <svg {...base}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
export const HeadphonesIcon = () => (
  <svg {...base}>
    <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
    <rect x="3" y="14" width="4.5" height="6.5" rx="1.6" />
    <rect x="16.5" y="14" width="4.5" height="6.5" rx="1.6" />
  </svg>
);
export const HeartIcon = ({ filled = false }: { filled?: boolean }) => (
  <svg {...base} fill={filled ? 'currentColor' : 'none'}>
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" />
  </svg>
);
export const PinIcon = () => (
  <svg {...base}>
    <path d="M9 4h6l-1 6 3 3H7l3-3-1-6Z" />
    <path d="M12 13v7" />
  </svg>
);
/** Two lines that join and part again: a crossing. */
export const BreedIcon = () => (
  <svg {...base}>
    <path d="M5 4c0 6 14 10 14 16" />
    <path d="M19 4c0 6-14 10-14 16" />
    <path d="M8 7h8M8 17h8" />
  </svg>
);
export const DiceIcon = () => (
  <svg {...base}>
    <rect x="4" y="4" width="16" height="16" rx="3.5" />
    <path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" strokeWidth={2.6} />
  </svg>
);
export const LockIcon = () => (
  <svg {...base} width={12} height={12} strokeWidth={2.6}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);
export const BranchIcon = () => (
  <svg {...base}>
    <circle cx="6" cy="5" r="2" />
    <circle cx="6" cy="19" r="2" />
    <circle cx="18" cy="8" r="2" />
    <path d="M6 7v10M18 10c0 4-6 3-11 6" />
  </svg>
);
export const TrashIcon = () => (
  <svg {...base}>
    <path d="M4 7h16M10 11v6M14 11v6" />
    <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </svg>
);
export const ShareIcon = () => (
  <svg {...base}>
    <path d="M12 15V4M8 8l4-4 4 4" />
    <path d="M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
  </svg>
);
export const SyncIcon = () => (
  <svg {...base}>
    <path d="M20 11a8 8 0 0 0-14.6-4.5M4 4v3h3" />
    <path d="M4 13a8 8 0 0 0 14.6 4.5M20 20v-3h-3" />
  </svg>
);
export const ScissorsIcon = () => (
  <svg {...base}>
    <circle cx="6" cy="6" r="2.5" />
    <circle cx="6" cy="18" r="2.5" />
    <path d="M8.2 7.5 20 18M8.2 16.5 20 6" />
  </svg>
);
export const CopyIcon = () => (
  <svg {...base}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
  </svg>
);
export const PasteIcon = () => (
  <svg {...base}>
    <path d="M9 5H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
    <rect x="9" y="3" width="6" height="4" rx="1" />
  </svg>
);
export const DuplicateIcon = () => (
  <svg {...base}>
    <rect x="4" y="4" width="11" height="11" rx="2" />
    <path d="M19 9v9a2 2 0 0 1-2 2H9M9.5 7v5M7 9.500h5" />
  </svg>
);
export const EraseIcon = () => (
  <svg {...base}>
    <path d="M8 19h11M5 14l8.500-8.500a1.500 1.500 0 0 1 2.100 0L19 8.900a1.500 1.500 0 0 1 0 2.100L11 19H8l-3-3a1.400 1.400 0 0 1 0-2z" />
  </svg>
);
/** Count-in: a metronome. */
export const MetronomeIcon = () => (
  <svg {...base}>
    <path d="M9.2 3.5h5.6L19 20.5H5z" />
    <path d="M12 16l5-9" />
    <path d="M8 16h8" />
  </svg>
);
export const FolderIcon = () => (
  <svg {...base}>
    <path d="M3.5 7.5a2 2 0 0 1 2-2h3.6l2 2.2h7.4a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
  </svg>
);
export const FolderPlusIcon = () => (
  <svg {...base}>
    <path d="M3.5 7.5a2 2 0 0 1 2-2h3.6l2 2.2h7.4a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
    <path d="M12 11v5M9.5 13.5h5" />
  </svg>
);
export const MoreIcon = () => (
  <svg {...base} fill="currentColor" stroke="none">
    <circle cx="6" cy="12" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="18" cy="12" r="1.6" />
  </svg>
);
/** Lines that get shorter: an order. */
export const SortIcon = () => (
  <svg {...base}>
    <path d="M4 6h11M4 12h8M4 18h5" />
    <path d="M18 8v10m0 0-3-3m3 3 3-3" />
  </svg>
);
/** Fewer lines under more: narrowing the list. */
export const FilterIcon = () => (
  <svg {...base}>
    <path d="M4 7h16M7 12h10M10 17h4" />
  </svg>
);
