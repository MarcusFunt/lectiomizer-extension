import { bookRoute } from '../ibog/links';
import { ORIGIN } from './client';

/** Lectio student pages, relative to /lectio/{school}/. */
export const PATHS = {
  home: 'forside.aspx',
  schedule: 'SkemaNy.aspx',
  assignments: 'OpgaverElev.aspx',
  messages: 'beskeder2.aspx',
  homework: 'material_lektieoversigt.aspx',
  absence: 'subnav/fravaerelev_fravaersaarsager.aspx',
  grades: 'grades/grade_report.aspx',
  documents: 'DokumentOversigt.aspx',
  books: 'BD/UserReservations.aspx',
  studyPlan: 'studieplan.aspx?displaytype=ugeteksttabel',
  descriptions: 'studieplan/undervisningsbeskrivelse.aspx',
  sps: 'Elev_SPS.aspx',
  studentCard: 'digitaltStudiekort.aspx',
  questionnaires: 'spoergeskema/spoergeskema_rapport.aspx',
  profile: 'indstillinger/studentIndstillinger.aspx',
} as const;

/** One forløb in the studieplan. */
export const phasePath = (id: string) => `studieplan/forloeb_vis.aspx?phaseid=${encodeURIComponent(id)}`;
/** Undervisningsbeskrivelse for one subject (Lectio's own default without an id). */
export const descriptionsPath = (subjectId?: string | null) => (subjectId ? `${PATHS.descriptions}?sel_fag_id=${encodeURIComponent(subjectId)}` : PATHS.descriptions);

/** A private appointment's form in Lectio; a new one without an id. */
export const appointmentPath = (id?: string | null) => `privat_aftale.aspx?${id ? `aftaleid=${encodeURIComponent(id)}&` : ''}prevurl=SkemaNy.aspx`;

/** Answer page of a Spørgeskema. */
export const questionnaireResultsPath = (id: string) => `spoergeskema/spoergeskemarapportering.aspx?id=${encodeURIComponent(id)}&prevurl=spoergeskema%2fspoergeskema_rapport.aspx`;
export const questionnairePath = (id: string) => `spoergeskema/spoergeskema_besvar.aspx?id=${encodeURIComponent(id)}&prevurl=spoergeskema%2fspoergeskema_rapport.aspx`;

/** Dokumenter: a folder in the overview (Lectio's own last folder without an id). */
export const documentsPath = (folderId?: string | null) => (folderId ? `${PATHS.documents}?folderid=${encodeURIComponent(folderId)}` : PATHS.documents);
// Lectio's "Gem" and "Slet" return to `prevurl` (to default.aspx without it), so
// every page opened from the app says it came from the folder overview.
const fromFolder = (folderId?: string | null) => `prevurl=${encodeURIComponent(documentsPath(folderId))}`;
/** A document's page (details, sharing, replace, delete). */
export const documentPath = (id: string, folderId?: string | null) => `dokumentrediger.aspx?dokumentid=${encodeURIComponent(id)}&${fromFolder(folderId)}`;
/** Lectio's "Ny fil": a new document in a folder, saved once a file is chosen. */
export const newDocumentPath = (folderId: string) => `dokumentrediger.aspx?folderid=${encodeURIComponent(folderId)}&${fromFolder(folderId)}`;
export const folderEditPath = (id: string) => `DokumentFolderRediger.aspx?folderid=${encodeURIComponent(id)}&${fromFolder(id)}`;
export const newFolderPath = (parentId: string) => `DokumentFolderRediger.aspx?parentfolderid=${encodeURIComponent(parentId)}&${fromFolder(parentId)}`;

export const schoolRoot = (schoolId: string) => `${ORIGIN}/lectio/${schoolId}/`;
export const pageUrl = (schoolId: string, path: string) => new URL(path, schoolRoot(schoolId)).href;
export const loginUrl = (schoolId: string) => `${ORIGIN}/lectio/${schoolId}/login.aspx`;

/** Turn a Lectio or iBog href into an in-app route when we have a view for it, otherwise null. */
export function appRoute(href: string | null | undefined): string | null {
  if (!href) return null;
  let url: URL;
  try {
    url = new URL(href, ORIGIN);
  } catch {
    return null;
  }
  if (!/lectio\.dk$/.test(url.hostname)) return bookRoute(url);
  const path = url.pathname.toLowerCase();
  const q = url.searchParams;
  if (/aktivitet\/aktivitetforside2?\.aspx$/.test(path) && q.get('absid')) {
    const tab = q.get('lectab');
    if (tab === 'elevindhold') return `/lesson/${q.get('absid')}/feedback`;
    if (!tab || tab === 'lektier') return `/lesson/${q.get('absid')}`;
  }
  if (/elevaflevering\.aspx$/.test(path) && q.get('exerciseid')) return assignmentRoute(q.get('exerciseid')!, q.get('elevid'));
  if (/skemany\.aspx$/.test(path)) {
    // Lectio links students and teachers both with and without type=…
    const type = (q.get('type') || '').toLowerCase();
    if ((type === 'elev' || !type) && q.get('elevid')) return `/students/${q.get('elevid')}`;
    if ((type === 'laerer' || !type) && q.get('laererid')) return `/teachers/${q.get('laererid')}`;
    if (type === 'lokale' && q.get('id')) return `/rooms/${q.get('id')}`;
    if (type === 'holdelement' && q.get('holdelementid')) return `/teams/${q.get('holdelementid')}`;
  }
  if (/privat_aftale\.aspx$/.test(path)) return `/schedule?aftale=${q.get('aftaleid') || 'ny'}`;
  if (/beskeder2\.aspx$/.test(path) && q.get('id')) return `/messages/${q.get('id')}`;
  if (/beskeder2\.aspx$/.test(path)) return '/messages';
  if (/forside\.aspx$/.test(path)) return '/';
  if (/skemany\.aspx$/.test(path) && !q.get('type')) return '/schedule';
  if (/opgaverelev\.aspx$/.test(path)) return '/assignments';
  if (/material_lektieoversigt\.aspx$/.test(path)) return '/homework';
  if (/grade_report\.aspx$/.test(path)) return '/grades';
  if (/^\/lectio\/\d+\/studieplan\.aspx$/.test(path)) return q.get('holdelementid') ? `/studyplan?hold=${q.get('holdelementid')}` : '/studyplan';
  // Only the forside of a forløb; its other tabs (quiz, undervisningsbeskrivelse) stay on Lectio.
  if (/studieplan\/forloeb_vis\.aspx$/.test(path) && q.get('phaseid') && !q.get('lectab')) return `/studyplan/${q.get('phaseid')}`;
  if (/studieplan\/undervisningsbeskrivelse\.aspx$/.test(path)) return q.get('sel_fag_id') ? `/descriptions?fag=${q.get('sel_fag_id')}` : '/descriptions';
  if (/bd\/userreservations\.aspx$/.test(path)) return '/books?tab=lent';
  if (/elev_sps\.aspx$/.test(path)) return '/profile/sps';
  if (/digitaltstudiekort\.aspx$/.test(path)) return '/profile/studentcard';
  if (/indstillinger\/studentindstillinger\.aspx$/.test(path)) return '/profile';
  if (/fravaerelev(_fravaersaarsager)?\.aspx$/.test(path)) return '/absence';
  // Templates open in display mode (mode=display) and can't be answered: those stay on Lectio.
  if (/spoergeskema\/spoergeskema_besvar\.aspx$/.test(path) && q.get('id') && !q.get('mode')) return `/questionnaires/${q.get('id')}`;
  if (/spoergeskema\/spoergeskemarapportering\.aspx$/.test(path) && q.get('id')) return `/questionnaires/${q.get('id')}/results`;
  if (/spoergeskema\/spoergeskema_rapport\.aspx$/.test(path)) return '/questionnaires';
  if (/\/dokumentoversigt\.aspx$/.test(path)) return q.get('folderid') ? `/documents?folder=${encodeURIComponent(q.get('folderid')!)}` : '/documents';
  if (/\/dokumentrediger\.aspx$/.test(path) && q.get('dokumentid')) return `/documents/${q.get('dokumentid')}`;
  if (/\/dokumentrediger\.aspx$/.test(path) && q.get('folderid')) return `/documents/new?folder=${encodeURIComponent(q.get('folderid')!)}`;
  if (/\/dokumentfolderrediger\.aspx$/.test(path) && q.get('folderid')) return `/documents/folders/${encodeURIComponent(q.get('folderid')!)}`;
  if (/\/dokumentfolderrediger\.aspx$/.test(path) && q.get('parentfolderid')) return `/documents/folders/new?parent=${encodeURIComponent(q.get('parentfolderid')!)}`;
  return null;
}

/** In-app route for an assignment. Lectio needs the student's elevid to open ElevAflevering.aspx. */
export function assignmentRoute(exerciseId: string, elevId?: string | null): string {
  return `/assignments/${encodeURIComponent(exerciseId)}${elevId ? `?elevid=${encodeURIComponent(elevId)}` : ''}`;
}

/** ElevAflevering.aspx path; without elevid Lectio answers with an error page. */
export function assignmentPath(exerciseId: string, elevId: string): string {
  const q = new URLSearchParams({ elevid: elevId, exerciseid: exerciseId, prevurl: PATHS.assignments });
  return `ElevAflevering.aspx?${q}`;
}
