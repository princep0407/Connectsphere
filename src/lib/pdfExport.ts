import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDate, formatNumberIN, todayISO } from './format';

export interface PdfKpiItem {
  label: string;
  value: string;
  sublabel?: string;
  tone?: 'slate' | 'indigo' | 'emerald' | 'amber';
}

export interface PdfEventAnalyticsRow {
  eventName: string;
  year: string;
  startDate: string;
  location: string;
  status: string;
  participatedNames: string[];
  invitedNames: string[];
  totalRegs: number;
  yajmans: number;
  attended: number;
  attendancePct: number;
  companiesCount: number;
  sevaCount: number;
  sankalp: number;
  deposit: number;
  pending: number;
  rate: number;
}

export interface PdfCompanyAnalyticsRow {
  companyName: string;
  category: string;
  city: string;
  primaryOwner: string;
  ownersCount: number;
  refsCount: number;
  eventsInvitedCount: number;
  eventNames: string[];
  participatedNames: string[];
  invitedNames: string[];
  registrationsCount: number;
  attendedCount: number;
  sevaCount: number;
  sankalp: number;
  deposit: number;
  pending: number;
  rate: number;
}

export interface PdfSpotlightPersonRow {
  personName: string;
  companyName: string;
  mobile: string;
  eventName: string;
  roleLabel: string;
  statusLabel: string;
  notes: string;
}

export interface PdfSpotlightSevaRow {
  eventName: string;
  companyOrContact: string;
  title: string;
  sankalp: number;
  deposit: number;
  pending: number;
  mode: string;
  receiverName: string;
}

export interface PdfEventWiseLogRow {
  eventName: string;
  year: string;
  categoryLabel: string;
  nameOrCompany: string;
  mobile: string;
  sankalp: number | null;
  deposit: number | null;
  pending: number | null;
  mode: string;
  receiverName: string;
  status: string;
}

type DocWithTable = jsPDF & { lastAutoTable?: { finalY: number } };

const MARGIN_X = 12;

/**
 * Sanitizes text for built-in PDF Helvetica (WinAnsi) so no corrupted glyphs appear.
 */
export function pdfText(raw: string | number | null | undefined, fallback = '-'): string {
  if (raw === null || raw === undefined) return fallback;
  const cleaned = String(raw)
    .replace(/₹/g, 'Rs. ')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/·/g, '|')
    .replace(/→/g, '->')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

export function pdfINR(amount: number | undefined | null): string {
  const safe = Number.isFinite(amount) ? Number(amount) : 0;
  return `Rs. ${formatNumberIN(Math.round(safe * 100) / 100)}`;
}

function getLastY(doc: jsPDF, fallbackY: number): number {
  const tableEnd = (doc as DocWithTable).lastAutoTable?.finalY;
  return typeof tableEnd === 'number' ? tableEnd : fallbackY;
}

function ensureSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 18) {
    doc.addPage();
    return 14;
  }
  return currentY;
}

function drawDocumentBanner(doc: jsPDF, title: string, subtitle: string): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const nowStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Top indigo banner
  doc.setFillColor(49, 46, 129); // indigo-900
  doc.rect(0, 0, pageWidth, 24, 'F');

  // Subtle accent strip
  doc.setFillColor(67, 56, 202); // indigo-700
  doc.rect(0, 24, pageWidth, 1.5, 'F');

  // Brand tag
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(199, 210, 254); // indigo-200
  doc.text('CONNECTSPHERE  |  ANALYTICS REPORT', MARGIN_X, 8);

  // Generated timestamp
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(224, 231, 255);
  doc.text(pdfText(`Generated: ${nowStr}`), pageWidth - MARGIN_X, 8, { align: 'right' });

  // Report title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfText(title), MARGIN_X, 16);

  // Subtitle / filter scope
  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(224, 231, 255);
    doc.text(pdfText(subtitle), MARGIN_X, 21.2);
  }

  return 31;
}

function drawSectionHeading(doc: jsPDF, y: number, title: string, subtitle?: string): number {
  const nextY = ensureSpace(doc, y, 18);
  // Left indigo bar
  doc.setFillColor(67, 56, 202);
  doc.rect(MARGIN_X, nextY, 2.2, subtitle ? 9.5 : 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfText(title), MARGIN_X + 5, nextY + 4.5);

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfText(subtitle), MARGIN_X + 5, nextY + 9);
    return nextY + 13;
  }

  return nextY + 9;
}

function drawKpiStrip(doc: jsPDF, y: number, items: PdfKpiItem[]): number {
  if (items.length === 0) return y;
  const startY = ensureSpace(doc, y, 22);
  const pageWidth = doc.internal.pageSize.getWidth();
  const usableWidth = pageWidth - MARGIN_X * 2;
  const gap = 3;
  const cardWidth = (usableWidth - gap * (items.length - 1)) / items.length;
  const cardHeight = 18;

  const toneColor: Record<NonNullable<PdfKpiItem['tone']>, [number, number, number]> = {
    slate: [15, 23, 42],
    indigo: [67, 56, 202],
    emerald: [21, 128, 61],
    amber: [180, 83, 9],
  };

  items.forEach((item, idx) => {
    const x = MARGIN_X + idx * (cardWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, startY, cardWidth, cardHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfText(item.label), x + 3, startY + 5);

    const rgb = toneColor[item.tone ?? 'slate'];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text(pdfText(item.value), x + 3, startY + 11.2);

    if (item.sublabel) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(pdfText(item.sublabel), x + 3, startY + 15.6);
    }
  });

  return startY + cardHeight + 6;
}

function finalizeAndSave(doc: jsPDF, filenameBase: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(MARGIN_X, pageHeight - 12, pageWidth - MARGIN_X, pageHeight - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('ConnectSphere - Formatted Analytics Report', MARGIN_X, pageHeight - 7.5);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - MARGIN_X, pageHeight - 7.5, { align: 'right' });
  }

  const cleanSlug = filenameBase.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  doc.save(`${cleanSlug}_${todayISO()}.pdf`);
}

function renderEventAnalyticsTable(doc: jsPDF, startY: number, rows: PdfEventAnalyticsRow[]): number {
  const totals = rows.reduce(
    (acc, r) => ({
      totalRegs: acc.totalRegs + r.totalRegs,
      yajmans: acc.yajmans + r.yajmans,
      attended: acc.attended + r.attended,
      sankalp: acc.sankalp + r.sankalp,
      deposit: acc.deposit + r.deposit,
      pending: acc.pending + r.pending,
    }),
    { totalRegs: 0, yajmans: 0, attended: 0, sankalp: 0, deposit: 0, pending: 0 }
  );
  const totalRate = totals.sankalp > 0 ? Math.round((totals.deposit / totals.sankalp) * 100) : 0;

  autoTable(doc, {
    startY,
    margin: { left: MARGIN_X, right: MARGIN_X, bottom: 16 },
    head: [
      [
        'Event & Venue',
        'Who Participated',
        'Invited Names',
        'Invited',
        'Yajman',
        'Attended',
        'Co.',
        'Sankalp',
        'Deposit',
        'Pending',
        'Rate',
      ],
    ],
    body: rows.map((r) => [
      pdfText(
        [
          r.eventName,
          [r.year, r.startDate ? formatDate(r.startDate) : '', r.location].filter(Boolean).join(' | '),
        ]
          .filter(Boolean)
          .join('\n')
      ),
      pdfText(r.participatedNames.length > 0 ? r.participatedNames.join(', ') : '-'),
      pdfText(r.invitedNames.length > 0 ? r.invitedNames.join(', ') : '-'),
      formatNumberIN(r.totalRegs),
      formatNumberIN(r.yajmans),
      r.totalRegs > 0 ? `${formatNumberIN(r.attended)} (${r.attendancePct}%)` : formatNumberIN(r.attended),
      formatNumberIN(r.companiesCount),
      pdfINR(r.sankalp),
      pdfINR(r.deposit),
      pdfINR(r.pending),
      `${r.rate}%`,
    ]),
    foot: [
      [
        `Total (${rows.length} Events)`,
        '',
        '',
        formatNumberIN(totals.totalRegs),
        formatNumberIN(totals.yajmans),
        formatNumberIN(totals.attended),
        '-',
        pdfINR(totals.sankalp),
        pdfINR(totals.deposit),
        pdfINR(totals.pending),
        `${totalRate}%`,
      ],
    ],
    showFoot: 'lastPage',
    headStyles: {
      fillColor: [238, 242, 255],
      textColor: [30, 27, 75],
      fontStyle: 'bold',
      fontSize: 7.2,
      lineWidth: 0.15,
      lineColor: [199, 210, 254],
      halign: 'left',
    },
    bodyStyles: {
      fontSize: 6.9,
      textColor: [30, 41, 59],
      cellPadding: 2,
      lineWidth: 0.1,
      lineColor: [226, 232, 240],
      valign: 'top',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.2,
      lineWidth: 0.2,
      lineColor: [203, 213, 225],
    },
    columnStyles: {
      0: { cellWidth: 38 },
      1: { cellWidth: 48, textColor: [6, 95, 70] },
      2: { cellWidth: 44 },
      3: { halign: 'right', cellWidth: 13 },
      4: { halign: 'right', cellWidth: 14 },
      5: { halign: 'right', cellWidth: 19 },
      6: { halign: 'right', cellWidth: 10 },
      7: { halign: 'right', cellWidth: 23 },
      8: { halign: 'right', cellWidth: 23, textColor: [21, 128, 61] },
      9: { halign: 'right', cellWidth: 23, textColor: [180, 83, 9] },
      10: { halign: 'right', cellWidth: 12, fontStyle: 'bold', textColor: [67, 56, 202] },
    },
  });

  return getLastY(doc, startY) + 8;
}

function renderCompanyAnalyticsTable(doc: jsPDF, startY: number, rows: PdfCompanyAnalyticsRow[]): number {
  const totals = rows.reduce(
    (acc, r) => ({
      attended: acc.attended + r.attendedCount,
      seva: acc.seva + r.sevaCount,
      sankalp: acc.sankalp + r.sankalp,
      deposit: acc.deposit + r.deposit,
      pending: acc.pending + r.pending,
    }),
    { attended: 0, seva: 0, sankalp: 0, deposit: 0, pending: 0 }
  );
  const totalRate = totals.sankalp > 0 ? Math.round((totals.deposit / totals.sankalp) * 100) : 0;

  autoTable(doc, {
    startY,
    margin: { left: MARGIN_X, right: MARGIN_X, bottom: 16 },
    head: [
      [
        'Company & City',
        'Owner / Refs',
        'Events',
        'Participated Names',
        'Invited Names',
        'Attended',
        'Seva',
        'Sankalp',
        'Deposit',
        'Pending',
        'Rate',
      ],
    ],
    body: rows.map((r) => [
      pdfText([r.companyName, [r.category, r.city].filter(Boolean).join(' | ')].filter(Boolean).join('\n')),
      pdfText([r.primaryOwner || '-', `${r.ownersCount} O | ${r.refsCount} R`].join('\n')),
      pdfText(
        [
          `${r.eventsInvitedCount} Events`,
          r.eventNames.length > 0 ? r.eventNames.join(', ') : '',
        ]
          .filter(Boolean)
          .join('\n')
      ),
      pdfText(r.participatedNames.length > 0 ? r.participatedNames.join(', ') : '-'),
      pdfText(r.invitedNames.length > 0 ? r.invitedNames.join(', ') : '-'),
      r.registrationsCount > 0 ? `${r.attendedCount}/${r.registrationsCount}` : '-',
      formatNumberIN(r.sevaCount),
      pdfINR(r.sankalp),
      pdfINR(r.deposit),
      pdfINR(r.pending),
      r.sevaCount > 0 ? `${r.rate}%` : '-',
    ]),
    foot: [
      [
        `Total (${rows.length} Companies)`,
        '',
        '',
        '',
        '',
        formatNumberIN(totals.attended),
        formatNumberIN(totals.seva),
        pdfINR(totals.sankalp),
        pdfINR(totals.deposit),
        pdfINR(totals.pending),
        `${totalRate}%`,
      ],
    ],
    showFoot: 'lastPage',
    headStyles: {
      fillColor: [238, 242, 255],
      textColor: [30, 27, 75],
      fontStyle: 'bold',
      fontSize: 7.2,
      lineWidth: 0.15,
      lineColor: [199, 210, 254],
      halign: 'left',
    },
    bodyStyles: {
      fontSize: 6.9,
      textColor: [30, 41, 59],
      cellPadding: 2,
      lineWidth: 0.1,
      lineColor: [226, 232, 240],
      valign: 'top',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.2,
      lineWidth: 0.2,
      lineColor: [203, 213, 225],
    },
    columnStyles: {
      0: { cellWidth: 34 },
      1: { cellWidth: 26 },
      2: { cellWidth: 34 },
      3: { cellWidth: 39, textColor: [6, 95, 70] },
      4: { cellWidth: 38 },
      5: { halign: 'right', cellWidth: 16 },
      6: { halign: 'right', cellWidth: 11 },
      7: { halign: 'right', cellWidth: 21 },
      8: { halign: 'right', cellWidth: 21, textColor: [21, 128, 61] },
      9: { halign: 'right', cellWidth: 21, textColor: [180, 83, 9] },
      10: { halign: 'right', cellWidth: 11, fontStyle: 'bold', textColor: [67, 56, 202] },
    },
  });

  return getLastY(doc, startY) + 8;
}

function renderSpotlightContent(
  doc: jsPDF,
  startY: number,
  params: {
    kpis: PdfKpiItem[];
    peopleTitle: string;
    peopleRows: PdfSpotlightPersonRow[];
    sevaRows: PdfSpotlightSevaRow[];
  }
): number {
  let y = drawKpiStrip(doc, startY, params.kpis);

  y = drawSectionHeading(doc, y, `${params.peopleTitle} (${params.peopleRows.length})`);
  if (params.peopleRows.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No participants or invitees recorded for this selection.', MARGIN_X, y + 3);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X, bottom: 16 },
      head: [['Full Name', 'Company Name', 'Mobile', 'Event Name', 'Role / Seva', 'Status / Attendance', 'Notes']],
      body: params.peopleRows.map((row) => [
        pdfText(row.personName),
        pdfText(row.companyName),
        pdfText(row.mobile),
        pdfText(row.eventName),
        pdfText(row.roleLabel),
        pdfText(row.statusLabel),
        pdfText(row.notes),
      ]),
      headStyles: {
        fillColor: [238, 242, 255],
        textColor: [30, 27, 75],
        fontStyle: 'bold',
        fontSize: 7.5,
        lineWidth: 0.15,
        lineColor: [199, 210, 254],
      },
      bodyStyles: {
        fontSize: 7.2,
        textColor: [30, 41, 59],
        cellPadding: 2.2,
        lineWidth: 0.1,
        lineColor: [226, 232, 240],
        valign: 'top',
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 40, fontStyle: 'bold' },
        1: { cellWidth: 40 },
        2: { cellWidth: 26 },
        3: { cellWidth: 42 },
        4: { cellWidth: 44, textColor: [67, 56, 202] },
        5: { cellWidth: 38, textColor: [21, 128, 61] },
        6: { cellWidth: 41 },
      },
    });
    y = getLastY(doc, y) + 8;
  }

  if (params.sevaRows.length > 0) {
    y = drawSectionHeading(doc, y, `Seva & Financial History (${params.sevaRows.length})`);
    const totals = params.sevaRows.reduce(
      (acc, cm) => ({
        sankalp: acc.sankalp + cm.sankalp,
        deposit: acc.deposit + cm.deposit,
        pending: acc.pending + cm.pending,
      }),
      { sankalp: 0, deposit: 0, pending: 0 }
    );

    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X, bottom: 16 },
      head: [['Event', 'Company / Contact', 'Seva Purpose / Title', 'Sankalp', 'Deposit', 'Pending', 'Mode', 'Receiver']],
      body: params.sevaRows.map((cm) => [
        pdfText(cm.eventName),
        pdfText(cm.companyOrContact),
        pdfText(cm.title),
        pdfINR(cm.sankalp),
        pdfINR(cm.deposit),
        pdfINR(cm.pending),
        pdfText(cm.mode),
        pdfText(cm.receiverName),
      ]),
      foot: [
        [
          `Total (${params.sevaRows.length})`,
          '',
          '',
          pdfINR(totals.sankalp),
          pdfINR(totals.deposit),
          pdfINR(totals.pending),
          '',
          '',
        ],
      ],
      showFoot: 'lastPage',
      headStyles: {
        fillColor: [238, 242, 255],
        textColor: [30, 27, 75],
        fontStyle: 'bold',
        fontSize: 7.5,
        lineWidth: 0.15,
        lineColor: [199, 210, 254],
      },
      bodyStyles: {
        fontSize: 7.2,
        textColor: [30, 41, 59],
        cellPadding: 2.2,
        lineWidth: 0.1,
        lineColor: [226, 232, 240],
        valign: 'top',
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 7.5,
        lineWidth: 0.2,
        lineColor: [203, 213, 225],
      },
      columnStyles: {
        0: { cellWidth: 42 },
        1: { cellWidth: 48 },
        2: { cellWidth: 48 },
        3: { halign: 'right', cellWidth: 26 },
        4: { halign: 'right', cellWidth: 26, textColor: [21, 128, 61] },
        5: { halign: 'right', cellWidth: 26, textColor: [180, 83, 9] },
        6: { cellWidth: 24 },
        7: { cellWidth: 31 },
      },
    });
    y = getLastY(doc, y) + 8;
  }

  return y;
}

export function exportEventAnalyticsPdf(params: {
  scopeLabel: string;
  rows: PdfEventAnalyticsRow[];
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = drawDocumentBanner(doc, 'Event-Wise Analytics Report', params.scopeLabel);

  const totals = params.rows.reduce(
    (acc, r) => ({
      participated: acc.participated + r.participatedNames.length,
      invited: acc.invited + r.totalRegs,
      sankalp: acc.sankalp + r.sankalp,
      deposit: acc.deposit + r.deposit,
      pending: acc.pending + r.pending,
    }),
    { participated: 0, invited: 0, sankalp: 0, deposit: 0, pending: 0 }
  );
  const rate = totals.sankalp > 0 ? Math.round((totals.deposit / totals.sankalp) * 100) : 0;

  y = drawKpiStrip(doc, y, [
    { label: 'Total Events', value: formatNumberIN(params.rows.length), tone: 'slate' },
    {
      label: 'Participated / Invited',
      value: `${formatNumberIN(totals.participated)} / ${formatNumberIN(totals.invited)}`,
      tone: 'indigo',
    },
    { label: 'Total Sankalp', value: pdfINR(totals.sankalp), sublabel: `Deposit: ${pdfINR(totals.deposit)}`, tone: 'emerald' },
    { label: 'Pending Balance', value: pdfINR(totals.pending), sublabel: `Collection Rate: ${rate}%`, tone: 'amber' },
  ]);

  y = drawSectionHeading(
    doc,
    y,
    `Event-Wise Participation & Seva Breakdown (${params.rows.length})`,
    'Includes attended participants, Yajmans, Seva donors, invited members, and INR collection metrics.'
  );
  renderEventAnalyticsTable(doc, y, params.rows);

  finalizeAndSave(doc, 'connectsphere_event_analytics');
}

export function exportCompanyAnalyticsPdf(params: {
  scopeLabel: string;
  rows: PdfCompanyAnalyticsRow[];
  withEventsCount: number;
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = drawDocumentBanner(doc, 'Company-Wise Analytics Report', params.scopeLabel);

  const totals = params.rows.reduce(
    (acc, r) => ({
      sankalp: acc.sankalp + r.sankalp,
      deposit: acc.deposit + r.deposit,
      pending: acc.pending + r.pending,
    }),
    { sankalp: 0, deposit: 0, pending: 0 }
  );
  const rate = totals.sankalp > 0 ? Math.round((totals.deposit / totals.sankalp) * 100) : 0;

  y = drawKpiStrip(doc, y, [
    {
      label: 'Companies Listed',
      value: formatNumberIN(params.rows.length),
      sublabel: `${formatNumberIN(params.withEventsCount)} active in events`,
      tone: 'indigo',
    },
    { label: 'Total Sankalp', value: pdfINR(totals.sankalp), tone: 'slate' },
    { label: 'Total Deposit', value: pdfINR(totals.deposit), sublabel: `Collection Rate: ${rate}%`, tone: 'emerald' },
    { label: 'Pending Balance', value: pdfINR(totals.pending), tone: 'amber' },
  ]);

  y = drawSectionHeading(
    doc,
    y,
    `Company-Wise Events, Participants & Seva Summary (${params.rows.length})`,
    'Shows primary owners, references, event invitations, participated names, and financial totals.'
  );
  renderCompanyAnalyticsTable(doc, y, params.rows);

  finalizeAndSave(doc, 'connectsphere_company_analytics');
}

export function exportSpotlightAnalyticsPdf(params: {
  title: string;
  subtitle: string;
  kpis: PdfKpiItem[];
  peopleTitle: string;
  peopleRows: PdfSpotlightPersonRow[];
  sevaRows: PdfSpotlightSevaRow[];
  filenameSlug: string;
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const y = drawDocumentBanner(doc, params.title, params.subtitle);
  renderSpotlightContent(doc, y, params);
  finalizeAndSave(doc, params.filenameSlug);
}

export function exportEventWiseDetailedLogPdf(params: {
  scopeLabel: string;
  rows: PdfEventWiseLogRow[];
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = drawDocumentBanner(doc, 'Event-Wise Seva, Invitee & Yajman Log', params.scopeLabel);

  const totals = params.rows.reduce(
    (acc, r) => ({
      sankalp: acc.sankalp + (r.sankalp ?? 0),
      deposit: acc.deposit + (r.deposit ?? 0),
      pending: acc.pending + (r.pending ?? 0),
    }),
    { sankalp: 0, deposit: 0, pending: 0 }
  );

  y = drawSectionHeading(doc, y, `Detailed Records (${params.rows.length})`);

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN_X, right: MARGIN_X, bottom: 16 },
    head: [['Event', 'Year', 'Category', 'Person / Company', 'Mobile', 'Sankalp', 'Deposit', 'Pending', 'Mode', 'Receiver', 'Status']],
    body: params.rows.map((r) => [
      pdfText(r.eventName),
      pdfText(r.year),
      pdfText(r.categoryLabel),
      pdfText(r.nameOrCompany),
      pdfText(r.mobile),
      r.sankalp !== null ? pdfINR(r.sankalp) : '-',
      r.deposit !== null ? pdfINR(r.deposit) : '-',
      r.pending !== null ? pdfINR(r.pending) : '-',
      pdfText(r.mode),
      pdfText(r.receiverName),
      pdfText(r.status),
    ]),
    foot: [
      [
        `Total (${params.rows.length} Rows)`,
        '',
        '',
        '',
        '',
        pdfINR(totals.sankalp),
        pdfINR(totals.deposit),
        pdfINR(totals.pending),
        '',
        '',
        '',
      ],
    ],
    showFoot: 'lastPage',
    headStyles: {
      fillColor: [238, 242, 255],
      textColor: [30, 27, 75],
      fontStyle: 'bold',
      fontSize: 7.2,
      lineWidth: 0.15,
      lineColor: [199, 210, 254],
    },
    bodyStyles: {
      fontSize: 6.9,
      textColor: [30, 41, 59],
      cellPadding: 2,
      lineWidth: 0.1,
      lineColor: [226, 232, 240],
      valign: 'top',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.2,
      lineWidth: 0.2,
      lineColor: [203, 213, 225],
    },
    columnStyles: {
      0: { cellWidth: 34 },
      1: { cellWidth: 12 },
      2: { cellWidth: 22, textColor: [67, 56, 202] },
      3: { cellWidth: 42 },
      4: { cellWidth: 24 },
      5: { halign: 'right', cellWidth: 24 },
      6: { halign: 'right', cellWidth: 24, textColor: [21, 128, 61] },
      7: { halign: 'right', cellWidth: 24, textColor: [180, 83, 9] },
      8: { cellWidth: 20 },
      9: { cellWidth: 25 },
      10: { cellWidth: 20 },
    },
  });

  finalizeAndSave(doc, 'connectsphere_event_detailed_log');
}

export function exportFullAnalyticsPdf(params: {
  scopeLabel: string;
  executiveKpis: PdfKpiItem[];
  spotlight?: {
    title: string;
    kpis: PdfKpiItem[];
    peopleTitle: string;
    peopleRows: PdfSpotlightPersonRow[];
    sevaRows: PdfSpotlightSevaRow[];
  } | null;
  eventRows: PdfEventAnalyticsRow[];
  companyRows: PdfCompanyAnalyticsRow[];
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = drawDocumentBanner(doc, 'ConnectSphere Executive Analytics Report', params.scopeLabel);

  y = drawKpiStrip(doc, y, params.executiveKpis);

  if (params.spotlight) {
    y = drawSectionHeading(doc, y, params.spotlight.title);
    y = renderSpotlightContent(doc, y, {
      kpis: params.spotlight.kpis,
      peopleTitle: params.spotlight.peopleTitle,
      peopleRows: params.spotlight.peopleRows,
      sevaRows: params.spotlight.sevaRows,
    });
  }

  if (params.eventRows.length > 0) {
    if (y > 45) {
      doc.addPage();
      y = 14;
    }
    y = drawSectionHeading(
      doc,
      y,
      `Event-Wise Analytics (${params.eventRows.length})`,
      'Participants, invitees, attendance rate, companies, and Seva financial summary per event.'
    );
    y = renderEventAnalyticsTable(doc, y, params.eventRows);
  }

  if (params.companyRows.length > 0) {
    if (y > 45) {
      doc.addPage();
      y = 14;
    }
    y = drawSectionHeading(
      doc,
      y,
      `Company-Wise Analytics (${params.companyRows.length})`,
      'Owners, references, events invited, participated names, and Seva commitments per company.'
    );
    renderCompanyAnalyticsTable(doc, y, params.companyRows);
  }

  finalizeAndSave(doc, 'connectsphere_full_analytics_report');
}

export interface DynamicPdfSection {
  title: string;
  subtitle?: string;
  kpis?: PdfKpiItem[];
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
  foot?: string[];
  rightAlignCols?: number[];
}

function renderDynamicSectionTable(doc: jsPDF, startY: number, section: DynamicPdfSection): number {
  let y = drawSectionHeading(doc, startY, `${section.title} (${formatNumberIN(section.rows.length)})`, section.subtitle);
  if (section.kpis && section.kpis.length > 0) {
    y = drawKpiStrip(doc, y, section.kpis);
  }

  const colStyles: Record<number, { halign?: 'left' | 'right' | 'center' }> = {};
  (section.rightAlignCols ?? []).forEach((idx) => {
    colStyles[idx] = { halign: 'right' };
  });

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN_X, right: MARGIN_X, bottom: 16 },
    head: [section.headers.map((h) => pdfText(h))],
    body: section.rows.map((row) =>
      row.map((cell) => {
        if (cell === null || cell === undefined || cell === '') return '-';
        if (typeof cell === 'boolean') return cell ? 'Yes' : 'No';
        return pdfText(cell);
      })
    ),
    ...(section.foot ? { foot: [section.foot.map((f) => pdfText(f, ''))] } : {}),
    showFoot: 'lastPage',
    headStyles: {
      fillColor: [238, 242, 255],
      textColor: [30, 27, 75],
      fontStyle: 'bold',
      fontSize: section.headers.length > 9 ? 7.0 : 7.8,
      lineWidth: 0.15,
      lineColor: [199, 210, 254],
    },
    bodyStyles: {
      fontSize: section.headers.length > 9 ? 6.8 : 7.4,
      textColor: [30, 41, 59],
      cellPadding: 2.1,
      lineWidth: 0.1,
      lineColor: [226, 232, 240],
      valign: 'top',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.2,
      lineWidth: 0.2,
      lineColor: [203, 213, 225],
    },
    columnStyles: colStyles,
  });

  return getLastY(doc, y) + 8;
}

export function exportGenericTablePdf(params: {
  title: string;
  subtitle?: string;
  kpis?: PdfKpiItem[];
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
  foot?: string[];
  rightAlignCols?: number[];
  filename: string;
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = drawDocumentBanner(
    doc,
    params.title,
    params.subtitle || `Total Records: ${formatNumberIN(params.rows.length)}`
  );

  if (params.kpis && params.kpis.length > 0) {
    y = drawKpiStrip(doc, y, params.kpis);
  }

  renderDynamicSectionTable(doc, y, {
    title: params.title,
    headers: params.headers,
    rows: params.rows,
    foot: params.foot,
    rightAlignCols: params.rightAlignCols,
  });

  finalizeAndSave(doc, params.filename);
}

export function exportDynamicSectionsPdf(params: {
  title: string;
  subtitle: string;
  executiveKpis?: PdfKpiItem[];
  sections: DynamicPdfSection[];
  filename: string;
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = drawDocumentBanner(doc, params.title, params.subtitle);

  if (params.executiveKpis && params.executiveKpis.length > 0) {
    y = drawKpiStrip(doc, y, params.executiveKpis);
  }

  params.sections.forEach((section, index) => {
    if (index > 0 && y > 45) {
      doc.addPage();
      y = 14;
    }
    y = renderDynamicSectionTable(doc, y, section);
  });

  finalizeAndSave(doc, params.filename);
}
