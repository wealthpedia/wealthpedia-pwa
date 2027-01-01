import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CalendarClock,
  ChevronDown,
  CloudUpload,
  Droplets,
  Flame,
  Handshake,
  HelpCircle,
  KeyRound,
  Lock,
  PieChart,
  Repeat,
  Search,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useUIStore } from '../store/uiStore';

type TopicId = 'all' | 'tracking' | 'calendar' | 'habits' | 'security' | 'backup';

interface FaqItem {
  id: string;
  topic: Exclude<TopicId, 'all'>;
  question: string;
  answer: string;
  icon: typeof Wallet;
}

const TOPICS: { id: TopicId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'tracking', label: 'Tracking' },
  { id: 'calendar', label: 'Money Calendar' },
  { id: 'habits', label: 'Habits' },
  { id: 'security', label: 'Security' },
  { id: 'backup', label: 'Backup' },
];

const FAQS: FaqItem[] = [
  {
    id: 'net-cashflow',
    topic: 'tracking',
    question: 'How is Net cashflow calculated?',
    answer:
      'Net cashflow equals your total monthly income minus expenses and invested amounts for the selected period. Savings percentage compares what you kept (income minus expenses) against total income.',
    icon: Wallet,
  },
  {
    id: 'money-score',
    topic: 'tracking',
    question: 'How is my Money score calculated?',
    answer:
      'Money score rates your money habits out of 100 across 5 behavioral pillars derived directly from your transactions — no manual budgets required. Use the month picker inside the Money score card to compare months.',
    icon: Award,
  },
  {
    id: 'worth-it',
    topic: 'tracking',
    question: 'How does the Worth it? check-in work?',
    answer:
      'Recent expenses appear in the Worth it? check-in card on the Dashboard so you can tag each as Worth it, Unsure, or Regret. Analytics aggregates those ratings into your Regret insights card for the selected month or range.',
    icon: HelpCircle,
  },
  {
    id: 'auto-budget',
    topic: 'tracking',
    question: 'How does Auto Budget set targets?',
    answer:
      'Budget targets are calculated automatically from your past 6 months of actual spending per category. This keeps targets realistic and adapts as your habits change.',
    icon: PieChart,
  },
  {
    id: 'small-leaks',
    topic: 'tracking',
    question: 'What are Small leaks?',
    answer:
      'Small leaks highlights frequent micro-spends below your chosen amount threshold so you can see how small daily purchases add up over a month.',
    icon: Droplets,
  },
  {
    id: 'savings-window',
    topic: 'tracking',
    question: 'How does Window average on Savings rate work?',
    answer:
      'On Analytics, the Window average, Best month, and Weakest month all follow the range selected at the top (1M, 6M, 1Y, or YTD). Switch ranges to compare short-term vs year-to-date savings habits.',
    icon: TrendingUp,
  },
  {
    id: 'money-calendar',
    topic: 'calendar',
    question: 'How does Money Calendar work?',
    answer:
      'Money Calendar tracks recurring bills, EMIs, SIPs, and income. Choose Going out or Coming in, set the repeat cadence and ledger category, and Wealthpedia keeps your upcoming schedule visible.',
    icon: CalendarClock,
  },
  {
    id: 'calendar-autopost',
    topic: 'calendar',
    question: 'Are Fixed bills auto-posted to my Ledger?',
    answer:
      'Yes. Fixed Money Calendar items automatically post to your Ledger on their due date with catch-up protection and duplicate prevention, so your Dashboard totals stay accurate.',
    icon: CalendarClock,
  },
  {
    id: 'promises',
    topic: 'habits',
    question: 'How do Promises work?',
    answer:
      'Pick a spending category (or All spending, which includes Money Calendar bills), set a monthly limit, and choose a penalty to invest. Going over the limit marks that month broken; tapping Pay logs a Promise penalty into your chosen Investment category.',
    icon: Handshake,
  },
  {
    id: 'round-up',
    topic: 'habits',
    question: 'How does Round Up work?',
    answer:
      'Each eligible expense is rounded up virtually to your chosen step (10, 50, 100, or 500) without changing your logged expense amount. Multiply by your Boost (1×, 2×, or 3×) and sweep the jar into an Investment category when the month ends.',
    icon: Repeat,
  },
  {
    id: 'streaks',
    topic: 'habits',
    question: 'How do Streaks work?',
    answer:
      'Streaks tracks how many days you stay under your daily spending line on a monthly heatmap. Freeze days automatically protect your streak on occasional over-line days.',
    icon: Flame,
  },
  {
    id: 'app-lock',
    topic: 'security',
    question: 'How do I set up PIN, Password, or Biometrics?',
    answer:
      'Open Settings and go to Security. Turn on App lock, choose PIN or Password, set your credential, and toggle Biometrics for Face ID or fingerprint unlock. Tap Preview lock screen to test how it looks.',
    icon: Lock,
  },
  {
    id: 'privacy',
    topic: 'security',
    question: 'Does my financial data ever leave my device?',
    answer:
      'No. Wealthpedia is 100% offline-first. Your ledger, categories, and settings are stored strictly on your device — no servers, accounts, or tracking.',
    icon: ShieldCheck,
  },
  {
    id: 'backup-storage',
    topic: 'backup',
    question: 'Where is my backup data stored?',
    answer:
      'By default your data stays on your device. On the Back up now page, Wealthpedia creates an encrypted .wpbak file (or an .xlsx Excel workbook). Tap Save to Files in the Share Sheet to place it in iCloud Drive, Google Drive, or local storage.',
    icon: CloudUpload,
  },
  {
    id: 'restore-wpbak',
    topic: 'backup',
    question: 'Which backup files can I restore?',
    answer:
      'Tap Restore from backup in Settings and select an encrypted .wpbak backup file. You will see a full preview of record counts before anything is replaced. Excel exports (.xlsx) are export-only and cannot be restored.',
    icon: CloudUpload,
  },
  {
    id: 'passphrase-forgot',
    topic: 'backup',
    question: 'What if I forget my backup passphrase?',
    answer:
      'Backups are encrypted with AES-256-GCM using your passphrase. For security, Wealthpedia never stores or transmits your passphrase, so a forgotten passphrase cannot be recovered. Keep it in your password manager.',
    icon: KeyRound,
  },
];

export function HelpCentrePage() {
  const setRoute = useUIStore((s) => s.setRoute);
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState<TopicId>('all');
  const [openId, setOpenId] = useState<string | null>(FAQS[0].id);

  const visibleFaqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAQS.filter((item) => {
      const matchesTopic = topic === 'all' || item.topic === topic;
      const matchesQuery =
        !q ||
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q);
      return matchesTopic && matchesQuery;
    });
  }, [query, topic]);

  return (
    <div className="stack" style={{ gap: 16 }}>
      {/* Header (no logo on inner pages) */}
      <header className="row-between" style={{ paddingTop: 2 }}>
        <button
          type="button"
          className="record-back-btn"
          aria-label="Back to settings"
          onClick={() => setRoute('settings')}
        >
          <ArrowLeft size={20} />
        </button>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Help Centre</h1>
        <div style={{ width: 40 }} aria-hidden="true" />
      </header>

      {/* Search */}
      <div className="hc-search-wrap">
        <Search size={18} className="hc-search-icon" aria-hidden="true" />
        <input
          type="search"
          className="hc-search-input"
          aria-label="Search guides and FAQs"
          placeholder="Search guides & FAQs"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {/* Topic Filter Pills */}
      <div className="row-wrap" role="group" aria-label="Help topics" style={{ gap: 6 }}>
        {TOPICS.map((t) => {
          const active = topic === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className={`hc-pill ${active ? 'active' : ''}`}
              onClick={() => setTopic(t.id)}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Guides & FAQs Accordion */}
      <section className="stack-sm" aria-label="Guides and frequently asked questions" style={{ gap: 8 }}>
        <div className="row-between" style={{ padding: '0 2px' }}>
          <h2 className="set-section-label" style={{ margin: 0 }}>Guides &amp; FAQs</h2>
          <span className="text-muted num" style={{ fontSize: 12 }}>
            {visibleFaqs.length} {visibleFaqs.length === 1 ? 'article' : 'articles'}
          </span>
        </div>

        {visibleFaqs.length > 0 ? (
          <div className="set-card">
            {visibleFaqs.map((item) => {
              const Icon = item.icon;
              const isOpen = openId === item.id;
              return (
                <article key={item.id} className="hc-item">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    className="hc-toggle"
                    onClick={() => setOpenId(isOpen ? null : item.id)}
                  >
                    <span className="hc-toggle-left">
                      <span className="set-row-icon" style={{ width: 20 }}>
                        <Icon size={19} />
                      </span>
                      <span className="hc-question">{item.question}</span>
                    </span>
                    <ChevronDown
                      size={18}
                      className={`text-muted hc-chevron ${isOpen ? 'open' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <div className="hc-answer">
                      <p>{item.answer}</p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 20 }}>
            No matching guides found.
          </div>
        )}
      </section>

      {/* Still need help */}
      <div className="card row-between" style={{ borderRadius: 16 }}>
        <div>
          <div style={{ fontSize: 15.5, fontWeight: 700 }}>Still need help?</div>
          <div className="text-muted" style={{ fontSize: 12.5 }}>
            Reach out to our support team
          </div>
        </div>
        <a
          href="mailto:support@wealthpedia.app"
          className="btn btn-primary"
          style={{ borderRadius: 999, padding: '8px 16px', fontSize: 13.5, flexShrink: 0, textDecoration: 'none' }}
        >
          Contact Us
        </a>
      </div>
    </div>
  );
}
