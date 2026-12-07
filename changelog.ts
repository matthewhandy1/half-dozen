// Public changelog, newest first. Shown in the "What's New" window and at /changelog.
// Write entries for players: what they can now do, in plain words.

export interface ChangelogEntry {
  date: string; // YYYY-MM-DD
  title: string;
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-12-07',
    title: 'ROM hack Nuzlockes',
    items: [
      'Eight popular ROM hacks are now games you can pick for a run: Radical Red, Emerald Imperium, Emerald Kaizo, Platinum Kaizo, Blue Kaizo, Yellow Legacy, Crystal Legacy and Emerald Legacy.',
      "Each one has its own level caps, every area with its wild Pokémon, the catch planner, and a guide page at halfdozen.ca/nuzlocke.",
      "Pokémon you catch get the hack's own types, abilities and base stats automatically, and evolving swaps in the new Pokémon's changes. They're marked with a * and can still be edited.",
      "Yellow Legacy's changed type chart (Ghost beats Psychic, Bug is neutral against Poison) is used in its runs, its catch planner and its guide page. Loading a Yellow Legacy party into the team builder switches the matchup charts to it, with a button to go back to the standard chart.",
      'The data comes from each hack\'s own documentation and is free for everyone. Spot something wrong? Let us know through Contact.',
    ],
  },
  {
    date: '2026-12-07',
    title: 'Nuzlocke catch planner',
    items: [
      "New Catch planner tab on your runs: every Pokémon you can still catch in areas you haven't used yet, with where to find it and what it evolves into. Filter by type or search, and tap an area to log it.",
      'With the dupes clause on, families you already caught are left out.',
      "It also shows your party's weak spots: types that hit several of your Pokémon super-effectively.",
      'Premium: Fill my gaps ranks the Pokémon you can still catch by how well they, or what they evolve into, cover those weak spots, and says why.',
    ],
  },
  {
    date: '2026-12-07',
    title: 'ROM hack edits',
    items: [
      "Playing a ROM hack that rebalances Pokémon? Open a Pokémon's editor and choose \"Playing a ROM hack?\" to change its base stats and abilities.",
      'Your numbers are used everywhere: stat totals, team averages and the type chart (give it Levitate and Ground moves stop hurting it). Edited Pokémon are marked with a *.',
      'Edits are saved with your teams, Box and share links. Reset puts the official stats back.',
      "Showdown text can't carry edited base stats or types, so the export window now says so when your team has edits. Edited abilities are exported.",
    ],
  },
  {
    date: '2026-12-05',
    title: 'Nuzlocke guides for 16 games',
    items: [
      'New guide pages with level caps for every gym leader and boss, and every area with its wild Pokémon, for 16 games. Find them under your runs, or at halfdozen.ca/nuzlocke/heartgold-soulsilver and friends.',
      'Each guide has a Start a run button that opens a new run set to that game.',
    ],
  },
  {
    date: '2026-12-05',
    title: 'Privacy page',
    items: [
      'New privacy page at halfdozen.ca/privacy (also in the footer): what we keep, why, and how to delete it.',
    ],
  },
  {
    date: '2026-12-05',
    title: 'Soul Link Nuzlockes',
    items: [
      'Play a Nuzlocke with a friend: open a run and tap Soul Link.',
      'Pokémon you each catch in the same area are a pair. When one falls, its partner goes to the graveyard too, on both sides, automatically.',
      'A new Soul Link tab shows every pair side by side, and each party card shows its partner.',
      'Starting a Soul Link is a Premium perk (Founding Trainers included). Joining one with a code is free; you just need an account.',
    ],
  },
  {
    date: '2026-12-05',
    title: 'Coming next year: Half Dozen Wrapped',
    items: [
      'At the end of 2027, see your year on Half Dozen: teams built, favourite Pokémon and types, Nuzlocke wins, wipes and what took your Pokémon out.',
      'To make it, we keep yearly counts of those things for signed-in accounts. Only you will see yours.',
      "Don't want it? Turn it off in the Vault under Profile, and your counts so far are deleted.",
    ],
  },
  {
    date: '2026-12-05',
    title: 'Share your Nuzlocke',
    items: [
      'New Share button on every run: get a link anyone can open to see your party, Box and graveyard.',
      'The page follows your run, so new catches, badges and deaths show up on their own.',
      'Post the link on Discord or Reddit and it shows a picture of your party and graveyard.',
      'Change your mind? Stop sharing and the link stops working.',
    ],
  },
  {
    date: '2026-12-04',
    title: 'Nuzlocke: area lists and level caps',
    items: [
      'Each game now has its list of areas. Start typing in Log Encounter, or open the new Areas tab to see where you still have an encounter to find.',
      'Pick an area and you will see the Pokémon that can be found there. Tap one to choose it. (Brilliant Diamond / Shining Pearl and Scarlet / Violet list areas only for now.)',
      'Level caps: the run shows the highest level on the next boss\'s team, based on your badges (trials in Alola). Use the arrows to step past the Elite Four or set it yourself. Party Pokémon over the cap are flagged.',
    ],
  },
  {
    date: '2026-12-04',
    title: 'Half Dozen Premium, and thank you, Founding Trainers',
    items: [
      'Everyone who made an account before today is a Founding Trainer: every Premium feature, free, for life. Thank you for being here early.',
      'Half Dozen stays free. Free accounts keep up to 10 saved teams and 3 Nuzlocke runs.',
      'Premium ($3 CAD a month on Ko-fi) removes those limits and helps pay for hosting and new features.',
      'Already over a limit? Nothing is deleted. You can still open, edit and delete everything; you just can\'t add more until you have room or go Premium.',
      'Paid on Ko-fi with a different email? Link it in the Vault under Profile.',
      'Premium terms are at halfdozen.ca/terms.',
    ],
  },
  {
    date: '2026-12-04',
    title: 'Nuzlocke tracker',
    items: [
      'New: a Nuzlocke tracker (the skull button at the top, or halfdozen.ca/nuzlocke).',
      'Log the first encounter in each area, with first-encounter, dupes and shiny clause reminders.',
      'Each run has its own party and Box. Bring builds over from your main Box if you like.',
      'Mark a Pokémon as fainted and it goes to the graveyard, with what took it out and where.',
      'Edit your party like any team (moves, items, evolutions), then send it to the team builder to check its matchups.',
      'Track badges, and mark runs as won or wiped.',
      'Half Dozen is free and ad-free. If you enjoy it, you can now support it on Ko-fi (link at the bottom of the page).',
    ],
  },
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

// Changes whenever a new entry is added (also for a second entry on the same day)
export const LATEST_CHANGE = `${CHANGELOG[0].date}:${CHANGELOG[0].title}`;
