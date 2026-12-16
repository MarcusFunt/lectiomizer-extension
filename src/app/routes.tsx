// Every page of the app, as children of a layout route: the extension's Shell
// (App.tsx) or the phone app's MobileShell (MobileApp.tsx).
import { lazy, Suspense } from 'react';
import { Navigate, type RouteObject } from 'react-router';
import { Skeleton } from '@/components/ui/skeleton';
import { routeLoaders } from './route-preload';

const HomePage = lazy(routeLoaders['/']);
const SchedulePage = lazy(routeLoaders['/schedule']);
const AssignmentsPage = lazy(routeLoaders['/assignments']);
const AssignmentPage = lazy(() => import('@/features/assignments/AssignmentPage'));
const HomeworkPage = lazy(routeLoaders['/homework']);
const MessagesPage = lazy(routeLoaders['/messages']);
const GradesPage = lazy(routeLoaders['/grades']);
const AbsencePage = lazy(routeLoaders['/absence']);
const LessonPage = lazy(() => import('@/features/lesson/LessonPage'));
const FeedbackPage = lazy(() => import('@/features/lesson/FeedbackPage'));
const FeedbackWritePage = lazy(() => import('@/features/lesson/FeedbackWritePage'));
const ChatPage = lazy(routeLoaders['/chat']);
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const PeoplePage = lazy(() => import('@/features/people/PeoplePage'));
const DirectoryDetailPage = lazy(() => import('@/features/people/DirectoryDetailPage'));
const QuestionnairesPage = lazy(routeLoaders['/questionnaires']);
const QuestionnairePage = lazy(() => import('@/features/questionnaires/QuestionnairePage'));
const QuestionnaireResultsPage = lazy(() => import('@/features/questionnaires/QuestionnaireResultsPage'));
const RoomsPage = lazy(() => import('@/features/rooms/RoomsPage'));
const TeamsPage = lazy(() => import('@/features/teams/TeamsPage'));
const TeamPage = lazy(() => import('@/features/teams/TeamPage'));
const GroupsPage = lazy(() => import('@/features/groups/GroupsPage'));
const StudyPlanPage = lazy(() => import('@/features/studyplan/StudyPlanPage'));
const PhasePage = lazy(() => import('@/features/studyplan/PhasePage'));
const DescriptionsPage = lazy(() => import('@/features/descriptions/DescriptionsPage'));
const BooksPage = lazy(() => import('@/features/books/BooksPage'));
const ReaderPage = lazy(() => import('@/features/books/ReaderPage'));
const DocumentsPage = lazy(() => import('@/features/documents/DocumentsPage'));
const DocumentPage = lazy(() => import('@/features/documents/DocumentPage'));
const FolderPage = lazy(() => import('@/features/documents/FolderPage'));
const ProfilePage = lazy(() => import('@/features/profile/ProfilePage'));

export function Loading() {
  return (
    <div className="mx-auto max-w-[1100px] space-y-4 px-8 py-8 mobile:px-4 mobile:py-4">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-80" />
      <div className="grid gap-4 pt-4 md:grid-cols-3">
        <Skeleton className="h-40 md:col-span-2" />
        <Skeleton className="h-40" />
      </div>
    </div>
  );
}

export const lazyRoute = (Comp: React.ComponentType) => (
  <Suspense fallback={<Loading />}>
    <Comp />
  </Suspense>
);

export const pageRoutes: RouteObject[] = [
  { index: true, element: lazyRoute(HomePage) },
  { path: 'schedule', element: lazyRoute(SchedulePage) },
  { path: 'assignments', element: lazyRoute(AssignmentsPage) },
  { path: 'assignments/:id', element: lazyRoute(AssignmentPage) },
  { path: 'homework', element: lazyRoute(HomeworkPage) },
  { path: 'studyplan', element: lazyRoute(StudyPlanPage) },
  { path: 'studyplan/:id', element: lazyRoute(PhasePage) },
  { path: 'descriptions', element: lazyRoute(DescriptionsPage) },
  { path: 'books', element: lazyRoute(BooksPage) },
  { path: 'books/read/:host', element: lazyRoute(ReaderPage) },
  { path: 'documents', element: lazyRoute(DocumentsPage) },
  { path: 'documents/new', element: lazyRoute(DocumentPage) },
  { path: 'documents/folders/new', element: lazyRoute(FolderPage) },
  { path: 'documents/folders/:id', element: lazyRoute(FolderPage) },
  { path: 'documents/:id', element: lazyRoute(DocumentPage) },
  { path: 'profile', element: lazyRoute(ProfilePage) },
  { path: 'profile/:tab', element: lazyRoute(ProfilePage) },
  // Old addresses (bookmarks, links) from before Studiekort and SPS moved to the profile.
  { path: 'sps', element: <Navigate to="/profile/sps" replace /> },
  { path: 'studentcard', element: <Navigate to="/profile/studentcard" replace /> },
  { path: 'messages', element: lazyRoute(MessagesPage) },
  { path: 'messages/:id', element: lazyRoute(MessagesPage) },
  { path: 'grades', element: lazyRoute(GradesPage) },
  { path: 'absence', element: lazyRoute(AbsencePage) },
  { path: 'questionnaires', element: lazyRoute(QuestionnairesPage) },
  { path: 'questionnaires/:id', element: lazyRoute(QuestionnairePage) },
  { path: 'questionnaires/:id/results', element: lazyRoute(QuestionnaireResultsPage) },
  { path: 'lesson/:id', element: lazyRoute(LessonPage) },
  { path: 'lesson/:id/feedback', element: lazyRoute(FeedbackPage) },
  { path: 'lesson/:id/feedback/write', element: lazyRoute(FeedbackWritePage) },
  { path: 'students', element: lazyRoute(() => <PeoplePage kind="elev" />) },
  { path: 'students/:id', element: lazyRoute(() => <DirectoryDetailPage kind="elev" />) },
  { path: 'teachers', element: lazyRoute(() => <PeoplePage kind="laerer" />) },
  { path: 'teachers/:id', element: lazyRoute(() => <DirectoryDetailPage kind="laerer" />) },
  { path: 'teams', element: lazyRoute(TeamsPage) },
  { path: 'teams/:id', element: lazyRoute(TeamPage) },
  { path: 'groups', element: lazyRoute(GroupsPage) },
  { path: 'groups/:id', element: lazyRoute(() => <TeamPage kind="gruppe" />) },
  { path: 'rooms', element: lazyRoute(RoomsPage) },
  { path: 'rooms/:id', element: lazyRoute(() => <DirectoryDetailPage kind="lokale" />) },
  { path: 'chat', element: lazyRoute(ChatPage) },
  { path: 'chat/:id', element: lazyRoute(ChatPage) },
  { path: 'settings', element: lazyRoute(SettingsPage) },
  { path: 'wrapped', element: lazyRoute(lazy(() => import('@/features/wrapped/WrappedPage'))) },
];
