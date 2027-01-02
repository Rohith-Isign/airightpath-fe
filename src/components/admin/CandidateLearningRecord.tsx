import {
  ClipboardCheck,
  Code2,
  Languages,
  ListChecks,
  Map as MapIcon,
  MessagesSquare,
  NotebookPen,
} from 'lucide-react';
import { Tab, TabGroup, TabList, TabPanel } from '@/components/ui/Tabs';
import { CandidateLearningTracker } from '@/components/admin/CandidateLearningTracker';
import {
  CodingTab,
  CommunicationTab,
  InterviewsTab,
  NotesTab,
  PracticeTab,
  TestsTab,
} from '@/components/admin/LearningAnswers';

/**
 * Admin → User Management → candidate profile: everything the candidate did in
 * the Learning module. The first tab is the roadmap; the others list their work,
 * and each row opens to the answers, code or conversation. Read-only.
 */
export function CandidateLearningRecord({ email }: Readonly<{ email: string }>) {
  return (
    <TabGroup defaultTab="roadmap" variant="underline">
      <TabList className="flex-wrap">
        <Tab value="roadmap" icon={<MapIcon size={15} />}>
          Roadmap &amp; progress
        </Tab>
        <Tab value="tests" icon={<ClipboardCheck size={15} />}>
          Tests &amp; answers
        </Tab>
        <Tab value="practice" icon={<ListChecks size={15} />}>
          Practice
        </Tab>
        <Tab value="coding" icon={<Code2 size={15} />}>
          Coding tests
        </Tab>
        <Tab value="interviews" icon={<MessagesSquare size={15} />}>
          AI interview practice
        </Tab>
        <Tab value="english" icon={<Languages size={15} />}>
          Communication
        </Tab>
        <Tab value="notes" icon={<NotebookPen size={15} />}>
          Notes &amp; AI chats
        </Tab>
      </TabList>
      <TabPanel value="roadmap">
        <CandidateLearningTracker email={email} />
      </TabPanel>
      <TabPanel value="tests">
        <TestsTab email={email} />
      </TabPanel>
      <TabPanel value="practice">
        <PracticeTab email={email} />
      </TabPanel>
      <TabPanel value="coding">
        <CodingTab email={email} />
      </TabPanel>
      <TabPanel value="interviews">
        <InterviewsTab email={email} />
      </TabPanel>
      <TabPanel value="english">
        <CommunicationTab email={email} />
      </TabPanel>
      <TabPanel value="notes">
        <NotesTab email={email} />
      </TabPanel>
    </TabGroup>
  );
}
