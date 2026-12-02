import type {
  ActivityEventDto,
  CommentDto,
  PipelineItemDto,
  UserSummary,
} from '@noticelens/shared';
import { addDays, MOCK_NOW } from './util';

export const USERS: readonly UserSummary[] = [
  { id: 'u1', name: 'Ana Krause', email: 'ana@nordlicht.example', initials: 'AK' },
  { id: 'u2', name: 'Jonas Weber', email: 'jonas@nordlicht.example', initials: 'JW' },
  { id: 'u3', name: 'Mira Kovač', email: 'mira@nordlicht.example', initials: 'MK' },
  { id: 'u4', name: 'Tom Visser', email: 'tom@nordlicht.example', initials: 'TV' },
];

export const CURRENT_USER: UserSummary = {
  id: 'u1',
  name: 'Ana Krause',
  email: 'ana@nordlicht.example',
  initials: 'AK',
};

export function getUser(id: string | null): UserSummary | null {
  if (!id) return null;
  return USERS.find((user) => user.id === id) ?? null;
}

type Seed = readonly [
  tenderId: string,
  stage: PipelineItemDto['stage'],
  assignee: string | null,
  decision: PipelineItemDto['decision'],
];

const SEEDS: readonly Seed[] = [
  ['t05', 'watching', null, 'undecided'],
  ['t06', 'watching', 'u3', 'undecided'],
  ['t14', 'watching', null, 'undecided'],
  ['t03', 'qualifying', 'u2', 'undecided'],
  ['t09', 'qualifying', 'u1', 'undecided'],
  ['t02', 'preparing', 'u1', 'bid'],
  ['t10', 'preparing', 'u2', 'bid'],
  ['t17', 'submitted', 'u3', 'bid'],
  ['t21', 'submitted', 'u1', 'bid'],
  ['t19', 'won', 'u1', 'bid'],
  ['t12', 'lost', 'u4', 'bid'],
  ['t26', 'no-bid', 'u2', 'no-bid'],
];

export const PIPELINE_ITEMS: readonly PipelineItemDto[] = SEEDS.map(
  ([tenderId, stage, assigneeId, decision], index) => ({
    id: `pi-${tenderId}`,
    tenderId,
    profileId: 'p1',
    stage,
    position: index,
    assigneeId,
    version: 1,
    decision,
    decisionReason:
      decision === 'bid'
        ? 'Strong fit and references available.'
        : decision === 'no-bid'
          ? 'Value outside our range.'
          : '',
    noteCount: index % 4,
  }),
);

export function getActivity(tenderId: string): ActivityEventDto[] {
  const [ana, jonas, mira] = USERS;
  if (!ana || !jonas || !mira) throw new Error('Missing mock users');
  return [
    {
      id: `${tenderId}-a3`,
      actor: jonas,
      kind: 'comment',
      text: 'Added a note: "We can reuse the Dresden accessibility report."',
      at: addDays(MOCK_NOW, -0.2),
    },
    {
      id: `${tenderId}-a2`,
      actor: ana,
      kind: 'stage',
      text: 'Moved to Qualifying',
      at: addDays(MOCK_NOW, -1),
    },
    {
      id: `${tenderId}-a1`,
      actor: ana,
      kind: 'saved',
      text: 'Saved to the pipeline',
      at: addDays(MOCK_NOW, -2),
    },
    {
      id: `${tenderId}-a0`,
      actor: mira,
      kind: 'assign',
      text: 'Assigned to Jonas Weber',
      at: addDays(MOCK_NOW, -2.1),
    },
  ];
}

export function getComments(tenderId: string): CommentDto[] {
  const [, jonas, mira] = USERS;
  if (!jonas || !mira) throw new Error('Missing mock users');
  return [
    {
      id: `${tenderId}-c1`,
      author: jonas,
      body: 'We can reuse the Dresden accessibility report as a reference.',
      at: addDays(MOCK_NOW, -0.2),
    },
    {
      id: `${tenderId}-c2`,
      author: mira,
      body: '@Jonas please check the deadline for clarification questions.',
      at: addDays(MOCK_NOW, -1.4),
    },
  ];
}
