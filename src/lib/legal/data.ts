/**
 * What Overtone stores, in the words the privacy policy uses. The policy
 * renders these lists, and data.test.ts compares them with the code: a new
 * table or storage key fails the tests until somebody describes it here.
 */

export interface AccountData {
  title: string;
  /** Tables in `public` this covers. */
  tables: readonly string[];
  what: string;
}

export const ACCOUNT_DATA: readonly AccountData[] = [
  {
    title: 'Your profile',
    tables: ['profiles'],
    what: 'Your username, the date you joined, your plan (everyone is on the free one), whether you hide from leaderboards, and a copy of your drill settings. The settings include what you play and how much ear training you’ve done, if you told us. If you sign in with Google we also save your Google name. The app shows that name only to you.',
  },
  {
    title: 'Your practice sessions',
    tables: ['sessions'],
    what: 'For each session: the skill and level, what kind it was, when it started and ended, how many you got right, your typical answer time, your best run, and whether you passed if it was a level test. We also keep its seed, a code the app uses to make the same questions again.',
  },
  {
    title: 'Your answers',
    tables: ['answers'],
    what: 'For each practice question: what it tested, what you chose, the right answer, how long you took, the instrument, key and octave, and the time. Chord flashcards you grade yourself are in here too.',
  },
  {
    title: 'Your levels and review list',
    tables: ['skill_progress', 'item_stats'],
    what: 'The level you’re on in each skill, the levels you’ve passed, how often you’ve seen each item and got it right, and when it should come back.',
  },
  {
    title: 'The days you practised',
    tables: ['active_days'],
    what: 'One date for each day you finished a session. We work out your streak from these.',
  },
  {
    title: 'Daily challenge results',
    tables: ['daily_results'],
    what: 'Your score, accuracy, typical answer time and each answer you gave, for each daily challenge saved to your account.',
  },
  {
    title: 'Friend challenges',
    tables: ['challenges', 'challenge_results', 'challenge_invites'],
    what: 'The challenges you made, your score and answers in each one you played, the challenges friends sent you, and the challenge links you opened while signed in.',
  },
  {
    title: 'Friends and blocks',
    tables: ['friendships', 'friend_request_counts', 'blocks'],
    what: 'Your friends, requests waiting for an answer, how many requests you sent each day (there’s a daily limit), and the people you’ve blocked.',
  },
  {
    title: 'Reports',
    tables: ['reports'],
    what: 'If you report a player, we keep who sent the report, who it’s about, their username at the time, the reason you picked and the date. If someone reports you, we hold the same about you.',
  },
  {
    title: 'Reminders, if you turn them on',
    tables: ['push_subscriptions'],
    what: 'The notification address and keys your browser gives us, your time zone, the hour you chose and the date of the last reminder. One set for each browser.',
  },
];

/** Tables that hold nothing about a person, and why. */
export const TABLES_WITHOUT_PERSONAL_DATA: Readonly<Record<string, string>> = {
  daily_challenges: 'The question set everyone shares each day.',
  streaks: 'Unused. Streaks are worked out from active_days, and nothing writes here.',
};

export interface DeviceData {
  title: string;
  /**
   * Names as they appear in the code. One that ends in `:` or `-` is the start
   * of a longer key.
   */
  keys: readonly string[];
  what: string;
}

export const DEVICE_DATA: readonly DeviceData[] = [
  {
    title: 'Your progress',
    keys: [
      'overtone:skillProgress',
      'overtone:sessions',
      'overtone:answers',
      'overtone:itemStats',
      'overtone:activeDays',
    ],
    what: 'Your levels, sessions, review list, practice days and up to 5,000 recent answers. This is what lets you practise offline or without an account.',
  },
  {
    title: 'Changes waiting to sync',
    keys: ['overtone-sync', 'overtone:syncQueue:'],
    what: 'Practice you did offline while signed in. It uploads when you’re back online. If you sign out before then, it waits here until you sign in again.',
  },
  {
    title: 'Settings',
    keys: ['overtone:settings', 'theme'],
    what: 'Your drill settings, what you play, your experience, and light or dark mode.',
  },
  {
    title: 'MIDI keyboard',
    keys: ['overtone:midi'],
    what: 'Whether you use one, which one, and whether its notes play through the app.',
  },
  {
    title: 'Flashcard scores',
    keys: ['overtone:chord-flashcards'],
    what: 'Your score and streak for each chord flashcard deck, and the deck you used last.',
  },
  {
    title: 'Challenges in progress',
    keys: ['overtone:daily', 'overtone:challenge:'],
    what: 'Your answers so far, so you can close the app and carry on. We remove a friend challenge once it’s sent. The daily one stays until you play the next.',
  },
  {
    title: 'Who you sent a challenge to',
    keys: ['overtone:challenge-for:'],
    what: 'A friend’s username, until you close the tab.',
  },
  {
    title: 'Who was signed in',
    keys: ['overtone:last-user'],
    what: 'Your account’s ID and email address, so the app still knows you offline. Signing out removes it.',
  },
  {
    title: 'Sign-in cookies',
    keys: ['sb-', 'overtone-next'],
    what: 'One set keeps you signed in, and goes when you sign out. Another remembers the page you were on while you open your sign-in email, for up to an hour. The app has no advertising or tracking cookies.',
  },
  {
    title: 'Questions we’ve already asked',
    keys: ['overtone:onboarded', 'overtone:reminder-offer', 'overtone:merged:'],
    what: 'Notes that you’ve seen the welcome, answered the reminder offer, or decided whether to add this device’s progress to your account. That last one includes your account’s ID.',
  },
  {
    title: 'The app itself',
    keys: ['overtone-pages-', 'overtone-static', 'overtone-samples'],
    what: 'Screens, code and instrument sounds, saved so the app opens offline. None of it is about you.',
  },
];

/** Keys written by libraries, so there's nothing in our code to match them with. */
export const LIBRARY_KEYS: readonly string[] = ['theme', 'sb-'];
