// Public changelog, newest first. Shown in the "What's New" window and at /changelog.
// Write entries for players: what they can now do, in plain words.

export interface ChangelogEntry {
  date: string; // YYYY-MM-DD
  title: string;
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-12-04',
    title: 'Tera in the matrices, one Vault button, and this changelog',
    items: [
      'Defensive Matrix: a Tera switch shows each Pokémon as its Tera Type, so you can check what Terastallizing fixes (or breaks).',
      'Tera Blast now counts as your Tera Type in the Offensive Matrix.',
      'Signed in, your trainer and the Vault are one button at the top.',
      'Sign-in no longer cares about capital letters in your email address.',
      'Links to Half Dozen now show a proper preview image when shared.',
      'Security tightening behind the scenes.',
      'New: this changelog.',
    ],
  },
  {
    date: '2026-12-03',
    title: 'Showdown import and export, full competitive sets',
    items: [
      'Showdown import and export: paste a team, a single Pokémon or a whole Teambuilder backup, and copy your team back out for Showdown.',
      'Every team Pokémon now has a held item, nature, EVs and IVs (with final stats), level and Tera Type.',
      'Copy any saved team or Box Pokémon as Showdown text from the Vault.',
      'Your active team is kept when you refresh, even without an account.',
      'Forgot your password? Reset it by email from the sign-in window.',
      'Delete your account yourself from the Vault’s Profile tab.',
      'Short share links (halfdozen.ca/t/…) for teams and Pokémon.',
      'Much faster first load, and pop-ups that close with Escape and work with screen readers.',
      'Freeze-Dry, Flying Press and Thousand Arrows now hit for the right effectiveness.',
    ],
  },
  {
    date: '2026-02-28',
    title: 'New Pokémon picker',
    items: [
      'A new window for choosing Pokémon, with search and filters.',
    ],
  },
  {
    date: '2026-02-23',
    title: 'Accounts and cloud saving',
    items: [
      'Create an account to keep your teams, Box and rivals on every device.',
    ],
  },
  {
    date: '2026-02-04',
    title: 'Better Pokémon editing',
    items: [
      'A reworked screen for configuring each Pokémon.',
      'Regional variants load properly.',
      'More team-building insights.',
    ],
  },
  {
    date: '2026-01-30',
    title: 'Matrix insights',
    items: [
      'Insights for the Defensive and Offensive Matrices.',
      'Better cards and charts on phones.',
    ],
  },
  {
    date: '2026-01-28',
    title: 'Half Dozen launches',
    items: [
      'Build a team of six, see its type coverage, and scout rival teams.',
    ],
  },
];

export const LATEST_CHANGE = CHANGELOG[0].date;
