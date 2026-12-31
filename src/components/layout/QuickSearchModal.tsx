import { Building2, CalendarDays, ListChecks, Search, Users, Wallet } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  listCommitments,
  listCompanies,
  listContacts,
  listDynamicLists,
  listEvents,
} from '../../lib/firestoreService';
import { formatINR, getCompanyReferences } from '../../lib/format';
import type {
  Commitment,
  Company,
  Contact,
  DynamicList,
  EventRecord,
  NavSection,
} from '../../types/models';
import { Modal } from '../ui/Primitives';

interface SearchResult {
  id: string;
  section: NavSection;
  title: string;
  meta: string;
  icon: React.ReactNode;
}

export function QuickSearchModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection, recordId?: string) => void;
}) {
  const { t } = useApp();
  const [queryText, setQueryText] = useState('');
  const [loading, setLoading] = useState(false);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [lists, setLists] = useState<DynamicList[]>([]);
  const [commitments, setCommitments] = useState<Commitment[]>([]);

  useEffect(() => {
    if (!open) return;
    setQueryText('');
    setLoading(true);
    Promise.all([
      listCompanies(),
      listContacts(),
      listEvents(),
      listDynamicLists(),
      listCommitments(),
    ])
      .then(([c, ct, e, l, cm]) => {
        setCompanies(c);
        setContacts(ct);
        setEvents(e);
        setLists(l);
        setCommitments(cm);
      })
      .finally(() => setLoading(false));
  }, [open]);

  const results = useMemo<SearchResult[]>(() => {
    const q = queryText.trim().toLowerCase();
    const match = (...parts: (string | undefined)[]) =>
      !q || parts.some((p) => (p ?? '').toLowerCase().includes(q));

    const out: SearchResult[] = [];
    for (const c of companies) {
      const ownerText = (c.owners ?? []).flatMap((o) => [o.name, o.phone]);
      const refText = getCompanyReferences(c).flatMap((r) => [r.name, r.phone]);
      if (match(c.name, c.category, c.city, c.phone, c.email, c.gstNo, ...ownerText, ...refText)) {
        out.push({
          id: c.id,
          section: 'companies',
          title: c.name,
          meta: [t('navCompanies'), c.category, c.city].filter(Boolean).join(' · '),
          icon: <Building2 className="h-4 w-4 text-slate-400" />,
        });
      }
    }
    for (const ct of contacts) {
      if (match(ct.fullName, ct.mobile, ct.email, ct.city)) {
        out.push({
          id: ct.id,
          section: 'contacts',
          title: ct.fullName,
          meta: [t('navContacts'), ct.mobile, ct.city].filter(Boolean).join(' · '),
          icon: <Users className="h-4 w-4 text-slate-400" />,
        });
      }
    }
    for (const e of events) {
      if (match(e.name, e.location, e.startDate, e.status)) {
        out.push({
          id: e.id,
          section: 'events',
          title: e.name,
          meta: [t('navEvents'), e.startDate, e.location].filter(Boolean).join(' · '),
          icon: <CalendarDays className="h-4 w-4 text-slate-400" />,
        });
      }
    }
    for (const l of lists) {
      if (match(l.name, l.description, l.eventName)) {
        out.push({
          id: l.id,
          section: 'lists',
          title: l.name,
          meta: [t('navLists'), l.eventName || t('globalScope')].filter(Boolean).join(' · '),
          icon: <ListChecks className="h-4 w-4 text-slate-400" />,
        });
      }
    }
    for (const cm of commitments) {
      if (match(cm.title, cm.companyName, cm.contactName, cm.eventName, cm.category)) {
        out.push({
          id: cm.id,
          section: 'finance',
          title: cm.title,
          meta: [
            t('navFinance'),
            cm.companyName || cm.contactName || '',
            formatINR(cm.committedAmount),
          ]
            .filter(Boolean)
            .join(' · '),
          icon: <Wallet className="h-4 w-4 text-slate-400" />,
        });
      }
    }
    return out.slice(0, 24);
  }, [queryText, companies, contacts, events, lists, commitments, t]);

  return (
    <Modal open={open} title={t('search')} onClose={onClose} maxWidth="max-w-xl">
      <div className="space-y-4">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={t('quickSearch')}
            className="w-full rounded-md border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
          />
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500">{t('loading')}</div>
        ) : results.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">{t('noMatches')}</div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-md border border-slate-200 max-h-[50vh] overflow-y-auto">
            {results.map((r) => (
              <button
                key={`${r.section}_${r.id}`}
                type="button"
                onClick={() => {
                  onNavigate(r.section, r.id);
                  onClose();
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {r.icon}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-900 truncate">{r.title}</div>
                  <div className="text-xs text-slate-500 truncate">{r.meta}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
