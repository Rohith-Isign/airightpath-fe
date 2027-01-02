import type { CommLevel } from '@/types/communication.types';

export type ListeningMode = 'CONVERSATION_QA' | 'FILL_ANSWERS';

export interface ListeningTaskDef {
  id: string;
  level: CommLevel;
  mode: ListeningMode;
  title: string;
  badge: string;
  description: string;
}

export interface DialogueLine {
  speaker: string;
  role: string;
  text: string;
  /** Subtle voice differentiation so multi-speaker conversations feel natural. */
  pitch?: number;
}

export interface ListeningMcq {
  question: string;
  options: string[];
  correctIndex: number;
}

export interface ListeningBlank {
  id: string;
  /** Label shown beside the input (e.g., "Day", "Time", "Owner"). */
  label: string;
  /** Primary expected answer shown in review. */
  answer: string;
  /** Accepted lowercase synonyms/variants (numbers as digits or words, etc.). */
  accept: string[];
  placeholder?: string;
}

export interface ListeningScenario {
  id: string;
  taskId: string;
  level: CommLevel;
  mode: ListeningMode;
  title: string;
  context: string;
  lines: DialogueLine[];
  questions?: ListeningMcq[];
  /** Template summary displayed after audio finishes for FILL_ANSWERS (e.g. "Meeting is on {b1} at {b2}."). */
  summaryTemplate?: string;
  blanks?: ListeningBlank[];
  takeaway: string;
}

export const LISTENING_LEVELS: { key: CommLevel; label: string; hint: string }[] = [
  { key: 'BEGINNER', label: 'Basic', hint: 'Short, slow everyday & office conversations' },
  { key: 'INTERMEDIATE', label: 'Intermediate', hint: 'Stand-ups, bug triage & sprint calls' },
  { key: 'ADVANCED', label: 'Advanced', hint: 'Architecture debates, outages & briefings' },
];

export const LISTENING_TASKS: ListeningTaskDef[] = [
  // ── Basic ───────────────────────────────────────────────────────────────
  {
    id: 'basic-conv',
    level: 'BEGINNER',
    mode: 'CONVERSATION_QA',
    title: 'Conversation Q&A',
    badge: 'Dialogue',
    description: 'Listen to a short workplace conversation and answer multiple-choice questions once it finishes.',
  },
  {
    id: 'basic-fill',
    level: 'BEGINNER',
    mode: 'FILL_ANSWERS',
    title: 'Fill in the Answers',
    badge: 'Details',
    description: 'Listen to a simple announcement or explanation and fill in the key missing details.',
  },

  // ── Intermediate ────────────────────────────────────────────────────────
  {
    id: 'inter-conv',
    level: 'INTERMEDIATE',
    mode: 'CONVERSATION_QA',
    title: 'Conversation Q&A',
    badge: 'Dialogue',
    description: 'Follow realistic stand-up and code-review discussions and answer comprehension questions.',
  },
  {
    id: 'inter-fill',
    level: 'INTERMEDIATE',
    mode: 'FILL_ANSWERS',
    title: 'Fill in the Answers',
    badge: 'Details',
    description: 'Capture exact dates, owners, fixes, and causes from team briefings and fill the blanks.',
  },

  // ── Advanced ────────────────────────────────────────────────────────────
  {
    id: 'adv-conv',
    level: 'ADVANCED',
    mode: 'CONVERSATION_QA',
    title: 'Conversation Q&A',
    badge: 'Dialogue',
    description: 'Listen to fast-paced architecture trade-off debates and incident calls to catch subtle intent.',
  },
  {
    id: 'adv-fill',
    level: 'ADVANCED',
    mode: 'FILL_ANSWERS',
    title: 'Fill in the Answers',
    badge: 'Details',
    description: 'Extract SLA metrics, root causes, and cost targets from executive and engineering briefings.',
  },
];

export const LISTENING_SCENARIOS: ListeningScenario[] = [
  // ── Basic: Conversation Q&A (4 scenarios) ───────────────────────────────
  {
    id: 'l-bc-1',
    taskId: 'basic-conv',
    level: 'BEGINNER',
    mode: 'CONVERSATION_QA',
    title: 'Booking a Meeting Room',
    context: 'Two teammates plan a short demo meeting.',
    lines: [
      { speaker: 'Riya', role: 'Designer', text: 'Hi Karthik, are you free to show the new login screen tomorrow morning?', pitch: 1.08 },
      { speaker: 'Karthik', role: 'Developer', text: 'Yes, I am free after ten thirty. Should we book the small meeting room on the second floor?', pitch: 0.92 },
      { speaker: 'Riya', role: 'Designer', text: 'That sounds great. I will invite Neha too so she can check the colors.', pitch: 1.08 },
      { speaker: 'Karthik', role: 'Developer', text: 'Perfect, I will send the calendar invite for eleven o clock.', pitch: 0.92 },
    ],
    questions: [
      {
        question: 'What time is the meeting scheduled?',
        options: ['10:00 AM', '10:30 AM', '11:00 AM', '12:00 PM'],
        correctIndex: 2,
      },
      {
        question: 'Which floor is the meeting room on?',
        options: ['First floor', 'Second floor', 'Third floor', 'Ground floor'],
        correctIndex: 1,
      },
      {
        question: 'Why is Neha invited?',
        options: ['To fix backend bugs', 'To check the colors', 'To approve the budget', 'To take attendance'],
        correctIndex: 1,
      },
    ],
    takeaway: 'Listen past the first time mentioned ("10:30" is availability, "11:00" is the actual invite time).',
  },
  {
    id: 'l-bc-2',
    taskId: 'basic-conv',
    level: 'BEGINNER',
    mode: 'CONVERSATION_QA',
    title: 'Asking for Repository Access',
    context: 'A new intern speaks with IT support on day one.',
    lines: [
      { speaker: 'Sam', role: 'Intern', text: 'Hello, I just joined the frontend team and I cannot open our code repository.', pitch: 0.94 },
      { speaker: 'Maya', role: 'IT Support', text: 'Welcome Sam! Did you already verify your company email address?', pitch: 1.08 },
      { speaker: 'Sam', role: 'Intern', text: 'Yes, I clicked the link this morning. My manager said I need read and write access.', pitch: 0.94 },
      { speaker: 'Maya', role: 'IT Support', text: 'Got it. I have approved it now. Please refresh your browser in five minutes.', pitch: 1.08 },
    ],
    questions: [
      {
        question: 'Which team did Sam join?',
        options: ['QA team', 'Frontend team', 'Data team', 'Mobile team'],
        correctIndex: 1,
      },
      {
        question: 'What did Maya ask Sam to do first?',
        options: ['Wait for his manager', 'Restart his laptop', 'Verify his email address', 'Change his password'],
        correctIndex: 2,
      },
      {
        question: 'How soon should Sam refresh his browser?',
        options: ['In five minutes', 'In thirty minutes', 'Tomorrow morning', 'After lunch'],
        correctIndex: 0,
      },
    ],
    takeaway: 'Notice the key action requested at the end of a helpdesk call ("refresh in five minutes").',
  },
  {
    id: 'l-bc-3',
    taskId: 'basic-conv',
    level: 'BEGINNER',
    mode: 'CONVERSATION_QA',
    title: 'Updating the Contact Form',
    context: 'A product lead checks in on a small UI change.',
    lines: [
      { speaker: 'Ananya', role: 'Lead', text: 'Hi Dev, how is the contact form update going?', pitch: 1.08 },
      { speaker: 'Dev', role: 'Developer', text: 'Almost done. I added the phone number field, and now I am checking mobile layout.', pitch: 0.92 },
      { speaker: 'Ananya', role: 'Lead', text: 'Great, please make sure the phone field is optional, not required.', pitch: 1.08 },
      { speaker: 'Dev', role: 'Developer', text: 'Good catch! I will update that right now and share screenshots by four PM.', pitch: 0.92 },
    ],
    questions: [
      {
        question: 'Which new field did Dev add to the form?',
        options: ['Address', 'Company name', 'Phone number', 'Date of birth'],
        correctIndex: 2,
      },
      {
        question: 'What change did Ananya ask for?',
        options: ['Remove the form', 'Make phone number optional', 'Add a submit spinner', 'Change the button color'],
        correctIndex: 1,
      },
      {
        question: 'When will Dev share screenshots?',
        options: ['By 2 PM', 'By 3 PM', 'By 4 PM', 'Next morning'],
        correctIndex: 2,
      },
    ],
    takeaway: 'Requirements often slip into casual check-ins ("optional, not required"). Listen carefully for constraints.',
  },
  {
    id: 'l-bc-4',
    taskId: 'basic-conv',
    level: 'BEGINNER',
    mode: 'CONVERSATION_QA',
    title: 'Moving the Weekly Sync',
    context: 'Two colleagues reschedule a recurring meeting.',
    lines: [
      { speaker: 'David', role: 'Engineer', text: 'Hey Priya, I have a client call during our Thursday sync at three PM.', pitch: 0.92 },
      { speaker: 'Priya', role: 'Manager', text: 'No problem at all. Can we move it to Friday morning instead?', pitch: 1.08 },
      { speaker: 'David', role: 'Engineer', text: 'Friday at ten AM works well for me.', pitch: 0.92 },
      { speaker: 'Priya', role: 'Manager', text: 'Okay, I will update the recurring invite and keep it thirty minutes long.', pitch: 1.08 },
    ],
    questions: [
      {
        question: 'Why did David ask to move the meeting?',
        options: ['He is on leave', 'He has a client call', 'He has a release bug', 'The room is closed'],
        correctIndex: 1,
      },
      {
        question: 'When is the moved meeting?',
        options: ['Thursday at 3 PM', 'Friday at 9 AM', 'Friday at 10 AM', 'Monday at 10 AM'],
        correctIndex: 2,
      },
      {
        question: 'How long will the meeting last?',
        options: ['15 minutes', '30 minutes', '45 minutes', '60 minutes'],
        correctIndex: 1,
      },
    ],
    takeaway: 'Catch three scheduling anchors: why it changed, the new day/time, and the duration.',
  },

  // ── Basic: Fill in the Answers (4 scenarios) ────────────────────────────
  {
    id: 'l-bf-1',
    taskId: 'basic-fill',
    level: 'BEGINNER',
    mode: 'FILL_ANSWERS',
    title: 'Office Orientation Schedule',
    context: 'Listen to the HR welcome announcement and fill in the missing details.',
    lines: [
      {
        speaker: 'HR Host',
        role: 'Announcement',
        text: 'Welcome to the team! New joiner orientation starts on Monday at nine AM inside the Orchid conference room. Please bring your laptop charger and photo ID.',
        pitch: 1.05,
      },
    ],
    summaryTemplate: 'Orientation starts on {day} at {time} inside the {room} conference room.',
    blanks: [
      { id: 'day', label: 'Day', answer: 'Monday', accept: ['monday', 'mon'], placeholder: 'e.g. Tuesday' },
      { id: 'time', label: 'Time', answer: '9 AM', accept: ['9', '9am', '9 am', 'nine', 'nine am', '9:00', '9:00 am'], placeholder: 'e.g. 10 AM' },
      { id: 'room', label: 'Room Name', answer: 'Orchid', accept: ['orchid'], placeholder: 'Room name' },
    ],
    takeaway: 'Focus on nouns and numbers in announcements: Day, Time, and Location.',
  },
  {
    id: 'l-bf-2',
    taskId: 'basic-fill',
    level: 'BEGINNER',
    mode: 'FILL_ANSWERS',
    title: 'Daily Stand-up Reminder',
    context: 'Listen to the team reminder and fill in the blanks.',
    lines: [
      {
        speaker: 'Team Lead',
        role: 'Briefing',
        text: 'Just a quick reminder for everyone. Our daily stand-up runs for fifteen minutes every weekday. Please post your blockers in the Slack channel before nine thirty so we can start on time.',
        pitch: 0.94,
      },
    ],
    summaryTemplate: 'The stand-up lasts {duration} minutes, and blockers go in {channel} before {deadline}.',
    blanks: [
      { id: 'duration', label: 'Minutes', answer: '15', accept: ['15', 'fifteen'], placeholder: 'Number' },
      { id: 'channel', label: 'Where to post', answer: 'Slack', accept: ['slack', 'slack channel'], placeholder: 'Tool name' },
      { id: 'deadline', label: 'Before time', answer: '9:30', accept: ['9:30', '930', 'nine thirty', '9 30', '9:30 am'], placeholder: 'e.g. 9:00' },
    ],
    takeaway: 'Numbers and tool names ("15", "Slack", "9:30") are usually the core action details.',
  },
  {
    id: 'l-bf-3',
    taskId: 'basic-fill',
    level: 'BEGINNER',
    mode: 'FILL_ANSWERS',
    title: 'Laptop Pickup Notice',
    context: 'Listen to the IT desk message and fill in the missing details.',
    lines: [
      {
        speaker: 'IT Desk',
        role: 'Message',
        text: 'Hello, your replacement laptop is ready for pickup at Desk number four near the main lobby. The IT counter stays open until six PM, and you only need to show your employee badge.',
        pitch: 1.04,
      },
    ],
    summaryTemplate: 'Pick up the laptop at Desk {desk} before {closing} by showing your employee {item}.',
    blanks: [
      { id: 'desk', label: 'Desk Number', answer: '4', accept: ['4', 'four'], placeholder: 'Number' },
      { id: 'closing', label: 'Closing Time', answer: '6 PM', accept: ['6', '6pm', '6 pm', 'six', 'six pm', '6:00', '6:00 pm'], placeholder: 'e.g. 5 PM' },
      { id: 'item', label: 'Required Item', answer: 'badge', accept: ['badge', 'employee badge', 'id', 'id badge'], placeholder: 'Item' },
    ],
    takeaway: 'Listening for the exact pickup rules prevents missed trips or missing documents.',
  },
  {
    id: 'l-bf-4',
    taskId: 'basic-fill',
    level: 'BEGINNER',
    mode: 'FILL_ANSWERS',
    title: 'Git Training Session',
    context: 'Listen to the short training update and complete the summary.',
    lines: [
      {
        speaker: 'Coordinator',
        role: 'Update',
        text: 'Our beginner Git workshop takes place this Wednesday afternoon. Trainer Vikram will cover branching and pull requests. Please install Git on your computer before joining the session.',
        pitch: 0.96,
      },
    ],
    summaryTemplate: 'The Git workshop is on {day}, led by {trainer}, covering branching and {topic}.',
    blanks: [
      { id: 'day', label: 'Day', answer: 'Wednesday', accept: ['wednesday', 'wed'], placeholder: 'Day' },
      { id: 'trainer', label: 'Trainer', answer: 'Vikram', accept: ['vikram'], placeholder: 'Name' },
      { id: 'topic', label: 'Second Topic', answer: 'pull requests', accept: ['pull requests', 'pull request', 'pr', 'prs'], placeholder: 'Topic' },
    ],
    takeaway: 'Training announcements almost always give Date, Host, Topic, and Preparation step.',
  },

  // ── Intermediate: Conversation Q&A (4 scenarios) ────────────────────────
  {
    id: 'l-ic-1',
    taskId: 'inter-conv',
    level: 'INTERMEDIATE',
    mode: 'CONVERSATION_QA',
    title: 'Login Feature Delay Call',
    context: 'A project manager follows up on a delayed release ticket.',
    lines: [
      { speaker: 'Meera', role: 'PM', text: 'Hey Arjun, the release checklist says login recovery is still open. What happened?', pitch: 1.08 },
      { speaker: 'Arjun', role: 'Backend Dev', text: 'During QA we found a session timeout bug when users refreshed the page after losing Wi-Fi.', pitch: 0.92 },
      { speaker: 'Meera', role: 'PM', text: 'Understood. Does that put Friday’s demo at risk?', pitch: 1.08 },
      { speaker: 'Arjun', role: 'Backend Dev', text: 'No, the patch is already in code review. We will deploy it to staging tonight and run regression tomorrow morning.', pitch: 0.92 },
    ],
    questions: [
      {
        question: 'What triggered the session timeout bug?',
        options: ['Wrong password input', 'Refreshing after losing Wi-Fi', 'Browser dark mode', 'Slow database backup'],
        correctIndex: 1,
      },
      {
        question: 'Is Friday’s demo at risk?',
        options: ['Yes, delayed a week', 'Yes, cancelled', 'No, patch is already in review', 'Not mentioned'],
        correctIndex: 2,
      },
      {
        question: 'What happens tomorrow morning?',
        options: ['Code review starts', 'Regression testing runs', 'Stakeholders meet', 'Database migration'],
        correctIndex: 1,
      },
    ],
    takeaway: 'Track the status transition: problem found → patch in review → staging tonight → regression tomorrow.',
  },
  {
    id: 'l-ic-2',
    taskId: 'inter-conv',
    level: 'INTERMEDIATE',
    mode: 'CONVERSATION_QA',
    title: 'Code Review Sync',
    context: 'A senior developer reviews an export API pull request.',
    lines: [
      { speaker: 'Sonia', role: 'Senior Dev', text: 'Your CSV export endpoint works cleanly, Rohan. I just left one concern about memory usage.', pitch: 1.08 },
      { speaker: 'Rohan', role: 'Engineer', text: 'Right now it loads all database rows into a list before building the file.', pitch: 0.92 },
      { speaker: 'Sonia', role: 'Senior Dev', text: 'Exactly. With fifty thousand rows that could crash the container. Streaming chunks directly to the response would keep memory flat.', pitch: 1.08 },
      { speaker: 'Rohan', role: 'Engineer', text: 'Makes total sense. I will refactor that to stream in batches of one thousand rows and re-request review.', pitch: 0.92 },
    ],
    questions: [
      {
        question: 'What was Sonia’s main concern?',
        options: ['Slow CSS rendering', 'High memory usage', 'Wrong CSV headers', 'Missing authentication'],
        correctIndex: 1,
      },
      {
        question: 'What solution did Sonia recommend?',
        options: ['Caching in Redis', 'Adding pagination UI', 'Streaming chunks directly', 'Removing the endpoint'],
        correctIndex: 2,
      },
      {
        question: 'What batch size will Rohan use?',
        options: ['100 rows', '500 rows', '1,000 rows', '50,000 rows'],
        correctIndex: 2,
      },
    ],
    takeaway: 'Separate the risk number (50,000 rows) from the engineering choice (1,000-row batches).',
  },
  {
    id: 'l-ic-3',
    taskId: 'inter-conv',
    level: 'INTERMEDIATE',
    mode: 'CONVERSATION_QA',
    title: 'Staging Bug Triage',
    context: 'QA and frontend prioritize issues before release.',
    lines: [
      { speaker: 'Nisha', role: 'QA Lead', text: 'We have two open bugs in staging: duplicate payment clicks and a misaligned footer icon on tablet.', pitch: 1.06 },
      { speaker: 'Tariq', role: 'Frontend Dev', text: 'Duplicate clicks are definitely a release blocker. I will disable the button on submit and add a loading state.', pitch: 0.92 },
      { speaker: 'Nisha', role: 'QA Lead', text: 'Agreed. Should we push the footer alignment fix to the next minor patch?', pitch: 1.06 },
      { speaker: 'Tariq', role: 'Frontend Dev', text: 'Yes, let us keep this release tight and fix the icon early next week.', pitch: 0.92 },
    ],
    questions: [
      {
        question: 'Which bug is marked as a release blocker?',
        options: ['Misaligned footer icon', 'Duplicate payment clicks', 'Slow image loading', 'Missing tooltip'],
        correctIndex: 1,
      },
      {
        question: 'How will Tariq prevent duplicate clicks?',
        options: ['Add a captcha', 'Disable button & show loading', 'Hide the checkout page', 'Log out the user'],
        correctIndex: 1,
      },
      {
        question: 'When will the footer icon be fixed?',
        options: ['Immediately today', 'Before QA signs off', 'Next minor patch early next week', 'Never'],
        correctIndex: 2,
      },
    ],
    takeaway: 'Good triage calls clearly separate release blockers from cosmetic follow-ups.',
  },
  {
    id: 'l-ic-4',
    taskId: 'inter-conv',
    level: 'INTERMEDIATE',
    mode: 'CONVERSATION_QA',
    title: 'Sprint Scope Trade-off',
    context: 'Product asks for a last-minute addition mid-sprint.',
    lines: [
      { speaker: 'Karan', role: 'Product Manager', text: 'A client just asked if we can add custom PDF reports to Friday’s dashboard launch.', pitch: 0.94 },
      { speaker: 'Divya', role: 'Tech Lead', text: 'We can do that, or we can ship the core analytics dashboard on Friday and deliver PDF reports next Tuesday.', pitch: 1.08 },
      { speaker: 'Karan', role: 'Product Manager', text: 'What happens if we try both before Friday?', pitch: 0.94 },
      { speaker: 'Divya', role: 'Tech Lead', text: 'We would have to skip automated regression checks, which risks breaking the live charts. I recommend shipping clean core analytics first.', pitch: 1.08 },
    ],
    questions: [
      {
        question: 'What did the client ask to add?',
        options: ['Email alerts', 'Custom PDF reports', 'Role permissions', 'Mobile dark mode'],
        correctIndex: 1,
      },
      {
        question: 'When can PDF reports be delivered cleanly?',
        options: ['Friday morning', 'Next Tuesday', 'Next month', 'End of quarter'],
        correctIndex: 1,
      },
      {
        question: 'What risk did Divya flag if both ship Friday?',
        options: ['Higher cloud bills', 'Skipping automated regression checks', 'Losing database data', 'Missing API docs'],
        correctIndex: 1,
      },
    ],
    takeaway: 'Listen for trade-off framing: scope vs schedule vs quality risk.',
  },

  // ── Intermediate: Fill in the Answers (4 scenarios) ─────────────────────
  {
    id: 'l-if-1',
    taskId: 'inter-fill',
    level: 'INTERMEDIATE',
    mode: 'FILL_ANSWERS',
    title: 'API Migration Briefing',
    context: 'Listen to the engineering update and complete the summary.',
    lines: [
      {
        speaker: 'Backend Lead',
        role: 'Briefing',
        text: 'Starting this Thursday, all mobile clients should switch from version one to version two of the profile endpoint. The older endpoint returns a deprecation warning header and will be shut down on August fifteenth. Please contact Priya if your team needs test tokens.',
        pitch: 0.95,
      },
    ],
    summaryTemplate: 'Clients must move to API version {version} starting {day}; the old version retires on {date}.',
    blanks: [
      { id: 'version', label: 'New Version', answer: '2', accept: ['2', 'two', 'v2', 'version 2', 'version two'], placeholder: 'e.g. 2' },
      { id: 'day', label: 'Start Day', answer: 'Thursday', accept: ['thursday', 'thu'], placeholder: 'Day' },
      { id: 'date', label: 'Shutdown Date', answer: 'August 15', accept: ['august 15', 'august 15th', 'august fifteenth', 'aug 15', 'aug 15th', '15 august'], placeholder: 'Month Day' },
    ],
    takeaway: 'In migration notices, always lock down the target version, cutover day, and sunset date.',
  },
  {
    id: 'l-if-2',
    taskId: 'inter-fill',
    level: 'INTERMEDIATE',
    mode: 'FILL_ANSWERS',
    title: 'Database Maintenance Window',
    context: 'Listen to the ops briefing and fill in the exact details.',
    lines: [
      {
        speaker: 'Ops Engineer',
        role: 'Briefing',
        text: 'We are scheduling a database index upgrade on Saturday night from eleven PM to one AM. During this two-hour window, the reporting dashboard will stay in read-only mode, while login and core APIs remain online.',
        pitch: 1.05,
      },
    ],
    summaryTemplate: 'Maintenance runs on {day} for {hours} hours, putting the {service} dashboard in read-only mode.',
    blanks: [
      { id: 'day', label: 'Day', answer: 'Saturday', accept: ['saturday', 'sat', 'saturday night'], placeholder: 'Day' },
      { id: 'hours', label: 'Duration (hours)', answer: '2', accept: ['2', 'two'], placeholder: 'Number' },
      { id: 'service', label: 'Affected Dashboard', answer: 'reporting', accept: ['reporting', 'reporting dashboard'], placeholder: 'Module' },
    ],
    takeaway: 'Separate what goes read-only ("reporting") from what stays fully online ("login & core APIs").',
  },
  {
    id: 'l-if-3',
    taskId: 'inter-fill',
    level: 'INTERMEDIATE',
    mode: 'FILL_ANSWERS',
    title: 'Customer Support Escalation',
    context: 'Listen to the support summary and fill in the key facts.',
    lines: [
      {
        speaker: 'Support Lead',
        role: 'Summary',
        text: 'Enterprise client Northstar reported that bulk CSV uploads failed for files larger than twelve megabytes. The root cause was a strict gateway timeout limit. Raising the upload limit to twenty-five megabytes resolved the ticket completely.',
        pitch: 1.04,
      },
    ],
    summaryTemplate: 'Client {client} hit failures above {oldSize} MB; raising the limit to {newSize} MB fixed the issue.',
    blanks: [
      { id: 'client', label: 'Client Name', answer: 'Northstar', accept: ['northstar', 'north star'], placeholder: 'Client' },
      { id: 'oldSize', label: 'Failing Size (MB)', answer: '12', accept: ['12', 'twelve'], placeholder: 'Number' },
      { id: 'newSize', label: 'New Limit (MB)', answer: '25', accept: ['25', 'twenty five', 'twenty-five'], placeholder: 'Number' },
    ],
    takeaway: 'Support escalations hinge on who was affected, the threshold that broke, and the final fix value.',
  },
  {
    id: 'l-if-4',
    taskId: 'inter-fill',
    level: 'INTERMEDIATE',
    mode: 'FILL_ANSWERS',
    title: 'Performance Release Update',
    context: 'Listen to the sprint review summary and fill in the blanks.',
    lines: [
      {
        speaker: 'Frontend Lead',
        role: 'Update',
        text: 'In sprint fourteen, we lazy-loaded the heavy chart components and compressed banner images. As a result, mobile dashboard load time fell from six seconds down to two seconds, cutting bounce rates by thirty percent.',
        pitch: 0.94,
      },
    ],
    summaryTemplate: 'In sprint {sprint}, lazy-loading dropped load time to {seconds} seconds and cut bounce rates by {percent}%.',
    blanks: [
      { id: 'sprint', label: 'Sprint Number', answer: '14', accept: ['14', 'fourteen'], placeholder: 'Number' },
      { id: 'seconds', label: 'New Load Time (s)', answer: '2', accept: ['2', 'two'], placeholder: 'Number' },
      { id: 'percent', label: 'Bounce Drop (%)', answer: '30', accept: ['30', 'thirty', '30%'], placeholder: 'Number' },
    ],
    takeaway: 'Notice before-and-after metrics ("6s -> 2s") — always record the resulting figure accurately.',
  },

  // ── Advanced: Conversation Q&A (4 scenarios) ────────────────────────────
  {
    id: 'l-ac-1',
    taskId: 'adv-conv',
    level: 'ADVANCED',
    mode: 'CONVERSATION_QA',
    title: 'Monolith vs Microservices Debate',
    context: 'A VP of Engineering and Staff Architect debate early architecture.',
    lines: [
      { speaker: 'Vikram', role: 'VP Eng', text: 'Should we split notifications and billing into microservices right away since we expect ten times more traffic next year?', pitch: 0.92 },
      { speaker: 'Elena', role: 'Staff Architect', text: 'I would avoid splitting both right now. With a six-person team, distributed tracing and separate deployments would cut our feature velocity dramatically.', pitch: 1.08 },
      { speaker: 'Vikram', role: 'VP Eng', text: 'Then how do we protect checkout if email delivery suddenly stalls?', pitch: 0.92 },
      { speaker: 'Elena', role: 'Staff Architect', text: 'Keep a modular monolith with clean package boundaries, and push email jobs onto an asynchronous queue. Later, we can extract only the modules showing real scaling bottlenecks.', pitch: 1.08 },
    ],
    questions: [
      {
        question: 'Why does Elena push back against splitting immediately?',
        options: ['Microservices cost more in licenses', 'A small team loses velocity to operational overhead', 'Billing cannot run over HTTP', 'Notifications have no database'],
        correctIndex: 1,
      },
      {
        question: 'How does Elena keep checkout fast if email stalls?',
        options: ['Disable emails on weekends', 'Move email jobs to an async queue', 'Run emails inside the checkout transaction', 'Use client-side SMTP'],
        correctIndex: 1,
      },
      {
        question: 'When does she recommend extracting a service?',
        options: ['Immediately after hiring', 'When real scaling bottlenecks appear', 'After reaching 100 tables', 'Never'],
        correctIndex: 1,
      },
    ],
    takeaway: 'Senior discussions distinguish immediate protection (async queue) from premature splitting (microservices).',
  },
  {
    id: 'l-ac-2',
    taskId: 'adv-conv',
    level: 'ADVANCED',
    mode: 'CONVERSATION_QA',
    title: 'Production Checkout Outage',
    context: 'Incident commander coordinates live mitigation with SRE.',
    lines: [
      { speaker: 'Sarah', role: 'Incident Lead', text: 'Checkout five-hundred errors spiked to twelve percent four minutes ago. What changed?', pitch: 1.08 },
      { speaker: 'Omar', role: 'SRE', text: 'Release two-four-nine went out at ten twelve. It introduced a stricter payload parser rejecting older iOS clients.', pitch: 0.92 },
      { speaker: 'Sarah', role: 'Incident Lead', text: 'Roll back two-four-nine immediately rather than hot-patching in production.', pitch: 1.08 },
      { speaker: 'Omar', role: 'SRE', text: 'Rollback started. We will add contract tests against the previous mobile version before attempting a second rollout.', pitch: 0.92 },
    ],
    questions: [
      {
        question: 'What was the root cause of the 500 errors?',
        options: ['Database ran out of disk', 'A stricter payload parser rejecting older iOS clients', 'Expired SSL certificate', 'Redis cluster restart'],
        correctIndex: 1,
      },
      {
        question: 'Which mitigation strategy did Sarah choose?',
        options: ['Hot-patch in production', 'Immediate rollback', 'Restart the load balancer', 'Pause iOS traffic permanently'],
        correctIndex: 1,
      },
      {
        question: 'What safeguard will be added before redeploying?',
        options: ['Manual QA screenshots', 'Contract tests against older mobile versions', 'Bigger server instances', 'Disabling error logging'],
        correctIndex: 1,
      },
    ],
    takeaway: 'Under pressure, effective leaders choose fast mitigation (rollback) first, prevention (contract tests) second.',
  },
  {
    id: 'l-ac-3',
    taskId: 'adv-conv',
    level: 'ADVANCED',
    mode: 'CONVERSATION_QA',
    title: 'Build vs Buy Payments',
    context: 'Leadership evaluates custom billing versus a managed provider.',
    lines: [
      { speaker: 'Aarav', role: 'CTO', text: 'Building custom recurring billing avoids a two-percent transaction fee. Why are we still considering a third-party provider?', pitch: 0.92 },
      { speaker: 'Leena', role: 'Principal Eng', text: 'Transaction fees look obvious upfront, yet tax compliance, chargeback workflows, and PCI audits take two senior engineers full time every quarter.', pitch: 1.08 },
      { speaker: 'Aarav', role: 'CTO', text: 'So the hidden cost is mostly opportunity cost on our core roadmap?', pitch: 0.92 },
      { speaker: 'Leena', role: 'Principal Eng', text: 'Exactly. Buying handles commodity compliance so our team stays focused on the matching engine that actually wins customers.', pitch: 1.08 },
    ],
    questions: [
      {
        question: 'What initial benefit did Aarav point out for building in-house?',
        options: ['Faster launch', 'Avoiding a 2% transaction fee', 'Better mobile UI', 'Zero testing required'],
        correctIndex: 1,
      },
      {
        question: 'What ongoing burden did Leena emphasize?',
        options: ['CSS maintenance', 'Tax compliance, chargebacks & PCI audits', 'Customer onboarding emails', 'Hiring designers'],
        correctIndex: 1,
      },
      {
        question: 'Where does Leena want senior engineers focused?',
        options: ['Payment ledger UI', 'The core matching engine', 'Internal HR tools', 'DNS scripts'],
        correctIndex: 1,
      },
    ],
    takeaway: 'Catch strategic framing: upfront fee savings vs ongoing compliance & opportunity cost.',
  },
  {
    id: 'l-ac-4',
    taskId: 'adv-conv',
    level: 'ADVANCED',
    mode: 'CONVERSATION_QA',
    title: 'API Breaking Change Review',
    context: 'Platform and mobile teams align on schema evolution.',
    lines: [
      { speaker: 'Zara', role: 'Platform Lead', text: 'We want to rename the user score field from score to readinessScore in the summary API.', pitch: 1.08 },
      { speaker: 'Noah', role: 'Mobile Lead', text: 'Renaming it in place will break thousands of installed Android clients that cannot update overnight.', pitch: 0.92 },
      { speaker: 'Zara', role: 'Platform Lead', text: 'Fair point. We will add readinessScore as a new optional field and keep returning score for ninety days while tracking usage telemetry.', pitch: 1.08 },
      { speaker: 'Noah', role: 'Mobile Lead', text: 'Great — we will switch in the next release and confirm traffic drops to zero before you remove the old field.', pitch: 0.92 },
    ],
    questions: [
      {
        question: 'Why did Noah reject renaming the field in place?',
        options: ['It hurts SEO', 'Older installed Android clients would break', 'The name is too long', 'It increases JSON size by 50%'],
        correctIndex: 1,
      },
      {
        question: 'How long will the old field remain available?',
        options: ['7 days', '30 days', '90 days', '1 year'],
        correctIndex: 2,
      },
      {
        question: 'What confirms it is safe to remove the old field?',
        options: ['Manager approval only', 'Usage telemetry dropping to zero', 'Database backup completing', 'A new sprint starting'],
        correctIndex: 1,
      },
    ],
    takeaway: 'Listen for safe rollout patterns: additive field -> deprecation window -> telemetry confirmation.',
  },

  // ── Advanced: Fill in the Answers (4 scenarios) ─────────────────────────
  {
    id: 'l-af-1',
    taskId: 'adv-fill',
    level: 'ADVANCED',
    mode: 'FILL_ANSWERS',
    title: 'Post-mortem Action Plan',
    context: 'Listen to the engineering director summarize the outage review.',
    lines: [
      {
        speaker: 'Director',
        role: 'Post-mortem',
        text: 'Our automated rollback recovered service in four minutes, well inside our SLA target. The underlying trigger was an unindexed foreign key causing connection pool exhaustion. Moving forward, we will enforce query plan checks in CI and introduce canary deployments starting at five percent traffic.',
        pitch: 0.94,
      },
    ],
    summaryTemplate: 'Rollback restored service in {minutes} minutes; canary rollouts will now begin at {percent}% traffic after adding {check} checks in CI.',
    blanks: [
      { id: 'minutes', label: 'Recovery Minutes', answer: '4', accept: ['4', 'four'], placeholder: 'Number' },
      { id: 'percent', label: 'Canary Traffic (%)', answer: '5', accept: ['5', 'five', '5%'], placeholder: 'Number' },
      { id: 'check', label: 'CI Check Type', answer: 'query plan', accept: ['query plan', 'query', 'explain'], placeholder: 'Type of check' },
    ],
    takeaway: 'Executive post-mortems capture Recovery Time, Root Cause, and Concrete Preventative Gate.',
  },
  {
    id: 'l-af-2',
    taskId: 'adv-fill',
    level: 'ADVANCED',
    mode: 'FILL_ANSWERS',
    title: 'Cloud Cost Optimization Memo',
    context: 'Listen to the infrastructure review and fill in the targets.',
    lines: [
      {
        speaker: 'Cloud Lead',
        role: 'Memo',
        text: 'By consolidating duplicate analytics pipelines and moving cold backup archives to Glacier storage, monthly infrastructure spend dropped by twenty-eight percent. Next quarter we aim to right-size idle staging clusters to save another twelve thousand dollars annually.',
        pitch: 1.04,
      },
    ],
    summaryTemplate: 'Monthly spend fell by {drop}%, with cold backups moved to {storage}, targeting {savings}K annual savings next quarter.',
    blanks: [
      { id: 'drop', label: 'Spend Drop (%)', answer: '28', accept: ['28', 'twenty eight', 'twenty-eight', '28%'], placeholder: 'Number' },
      { id: 'storage', label: 'Archive Tier', answer: 'Glacier', accept: ['glacier', 'aws glacier', 's3 glacier'], placeholder: 'Storage tier' },
      { id: 'savings', label: 'Annual Target ($K)', answer: '12', accept: ['12', 'twelve', '12k', '12000', '12,000'], placeholder: 'e.g. 12' },
    ],
    takeaway: 'Separate achieved savings (28% monthly) from projected future savings ($12K annually).',
  },
  {
    id: 'l-af-3',
    taskId: 'adv-fill',
    level: 'ADVANCED',
    mode: 'FILL_ANSWERS',
    title: 'Reliability SLA Briefing',
    context: 'Listen to the quarterly reliability report and capture the metrics.',
    lines: [
      {
        speaker: 'SRE Lead',
        role: 'Briefing',
        text: 'For the third quarter, API availability reached ninety-nine point nine six percent, comfortably exceeding our target. However, median checkout latency rose slightly to three hundred forty milliseconds. Adding regional Redis caching is scheduled to bring latency under two hundred milliseconds.',
        pitch: 0.94,
      },
    ],
    summaryTemplate: 'Q3 availability hit {uptime}%, while regional {tool} caching aims to cut checkout latency under {target} ms.',
    blanks: [
      { id: 'uptime', label: 'Availability (%)', answer: '99.96', accept: ['99.96', '99.96%'], placeholder: 'e.g. 99.96' },
      { id: 'tool', label: 'Caching Tool', answer: 'Redis', accept: ['redis'], placeholder: 'Tool' },
      { id: 'target', label: 'Target Latency (ms)', answer: '200', accept: ['200', 'two hundred', '200ms'], placeholder: 'Number' },
    ],
    takeaway: 'Be precise with decimals ("99.96") and units ("ms") when reviewing SLO/SLA reports.',
  },
  {
    id: 'l-af-4',
    taskId: 'adv-fill',
    level: 'ADVANCED',
    mode: 'FILL_ANSWERS',
    title: 'Security Audit Briefing',
    context: 'Listen to the compliance briefing and complete the action summary.',
    lines: [
      {
        speaker: 'Security Officer',
        role: 'Briefing',
        text: 'External auditors completed the SOC two review with zero critical findings. They recommended shortening API access token expiry from thirty days down to twenty-four hours and enabling automated secret scanning across every GitHub repository before the end of October.',
        pitch: 1.04,
      },
    ],
    summaryTemplate: 'The {audit} review found zero critical issues, recommending {expiry}-hour token expiry and {scanning} scanning by October.',
    blanks: [
      { id: 'audit', label: 'Audit Name', answer: 'SOC 2', accept: ['soc 2', 'soc2', 'soc two'], placeholder: 'e.g. SOC 2' },
      { id: 'expiry', label: 'Token Expiry (hrs)', answer: '24', accept: ['24', 'twenty four', 'twenty-four'], placeholder: 'Hours' },
      { id: 'scanning', label: 'Scanning Type', answer: 'secret', accept: ['secret', 'secrets', 'secret scanning', 'automated secret'], placeholder: 'Type' },
    ],
    takeaway: 'Capture audit scope, new policy duration, and enforcement deadline accurately.',
  },
];

export function normalizeAnswer(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9.:\s]/g, '').replace(/\s+/g, ' ').trim();
}

export function isBlankCorrect(blank: ListeningBlank, userInput: string): boolean {
  const cleaned = normalizeAnswer(userInput);
  if (!cleaned) return false;
  return blank.accept.some((accepted) => normalizeAnswer(accepted) === cleaned);
}

export function pickRandomScenario(taskId: string, seenIds: string[], excludeId?: string): ListeningScenario {
  const pool = LISTENING_SCENARIOS.filter((s) => s.taskId === taskId);
  const unseen = pool.filter((s) => !seenIds.includes(s.id) && s.id !== excludeId);
  const candidates = unseen.length > 0 ? unseen : pool.filter((s) => s.id !== excludeId);
  const finalPool = candidates.length > 0 ? candidates : pool;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}
