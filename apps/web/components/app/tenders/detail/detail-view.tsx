'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, BookmarkCheck, Bookmark, ExternalLink } from 'lucide-react';
import { PIPELINE_STAGES, type PipelineStage } from '@noticelens/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AIBadge, FitBreakdown, RequirementItem, ScoreBadge, getScoreBand } from '@/components/tl';
import { CountryFlag } from '@/components/tl/country-flag';
import { CpvTag } from '@/components/tl/cpv-tag';
import { CitationChip } from '@/components/tl/citation-chip';
import { DeadlineChip } from '@/components/tl/deadline-chip';
import { useAppStore } from '@/components/app/app-store';
import { BlockSkeleton } from '@/components/app/page-header';
import { PartialNotice, useIsPartial } from '@/components/app/state/state-boundary';
import { formatDate, formatEurFull, stageLabel } from '@/lib/format';
import { getBidAssist, getFeedItem, getPassages, getRequirements } from '@/lib/mock/matches';
import { getProfile } from '@/lib/mock/profiles';
import { USERS } from '@/lib/mock/pipeline';
import { countryName, languageName, TENDERS } from '@/lib/mock/tenders';
import { daysUntil } from '@/lib/mock/util';
import { ActivityTab } from './activity-tab';
import { AskTab } from './ask-tab';
import { DecideTab } from './decide-tab';

const BAND_LABELS = { high: 'Strong fit', mid: 'Possible fit', low: 'Weak fit' } as const;
const BREAKDOWN_LABELS = [
  ['semantic', 'Semantic similarity'],
  ['cpv', 'CPV match'],
  ['country', 'Country'],
  ['value', 'Value in range'],
  ['keywords', 'Keywords'],
] as const;
const TABS = ['overview', 'ask', 'decide', 'activity'] as const;
type TabKey = (typeof TABS)[number];
const SIMILAR_COUNT = 3;
const UNASSIGNED = 'none';

export function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <BlockSkeleton className="h-16 w-2/3" />
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <BlockSkeleton className="h-96" />
        <BlockSkeleton className="h-72" />
      </div>
    </div>
  );
}

export function DetailView({ tenderId, initialTab }: { tenderId: string; initialTab: string }) {
  const { state, saveToPipeline, moveItem, assign } = useAppStore();
  const isPartial = useIsPartial();
  const profile = getProfile(state.profileId);
  const feedItem = getFeedItem(tenderId, state.profileId);
  const [tab, setTab] = React.useState<TabKey>(
    TABS.find((key) => key === initialTab) ?? 'overview',
  );
  const [highlightedId, setHighlightedId] = React.useState<string | null>(null);
  const [isOriginal, setIsOriginal] = React.useState(false);

  if (!feedItem) return null;
  const { tender, match } = feedItem;
  const passages = getPassages(tender);
  const requirements = getRequirements(tender, match.score);
  const assist = getBidAssist(match.score);
  const band = getScoreBand(match.score);
  const isPending = tender.aiStatus === 'pending' || isPartial;
  const pipelineItem = state.pipeline.find((entry) => entry.tenderId === tender.id);
  const daysLeft = daysUntil(tender.deadline);
  const similar = TENDERS.filter(
    (other) =>
      other.id !== tender.id &&
      other.cpv.some((cpv) => tender.cpv.some((mine) => mine.code === cpv.code)),
  ).slice(0, SIMILAR_COUNT);
  const counts = {
    met: requirements.filter((entry) => entry.state === 'met').length,
    unclear: requirements.filter((entry) => entry.state === 'unclear').length,
    notMet: requirements.filter((entry) => entry.state === 'not-met').length,
  };

  const openPassage = (passageId: string) => {
    setHighlightedId(passageId);
    setTab('ask');
  };

  return (
    <div>
      <Link
        href="/app/tenders"
        className="inline-flex items-center gap-1 text-sm text-accent hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back to tenders
      </Link>
      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold" lang={isOriginal ? tender.language : 'en'}>
            {isOriginal ? tender.titleOriginal : tender.title}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
            <span>{tender.buyer.name}</span>
            <CountryFlag code={tender.buyer.country} />
            <span>{countryName(tender.buyer.country)}</span>
            <span aria-hidden>·</span>
            <span>{tender.procedure}</span>
            <span aria-hidden>·</span>
            <span>Published {formatDate(tender.publishedAt)}</span>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm">
            {tender.language !== 'en' ? (
              <button
                type="button"
                onClick={() => setIsOriginal((current) => !current)}
                className="rounded-sm text-accent underline underline-offset-4"
              >
                {isOriginal ? 'Show English' : `Show original (${languageName(tender.language)})`}
              </button>
            ) : null}
            <a
              href={tender.tedUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 rounded-sm text-accent underline underline-offset-4"
            >
              View on TED <ExternalLink className="size-3.5" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-2">
            <ScoreBadge score={match.score} size="lg" />
            <span className="text-sm font-medium">{BAND_LABELS[band]}</span>
          </span>
          {pipelineItem ? (
            <Button variant="secondary" asChild>
              <Link href="/app/pipeline">
                <BookmarkCheck aria-hidden /> In pipeline: {stageLabel(pipelineItem.stage)}
              </Link>
            </Button>
          ) : (
            <Button onClick={() => saveToPipeline(tender.id)}>
              <Bookmark aria-hidden /> Save to pipeline
            </Button>
          )}
        </div>
      </header>

      <Tabs value={tab} onValueChange={(value) => setTab(value as TabKey)} className="mt-4">
        <TabsList className="w-full overflow-x-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="ask">Ask</TabsTrigger>
          <TabsTrigger value="decide">Decide</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        <div className="mt-4 grid items-start gap-4 xl:grid-cols-[1fr_20rem]">
          <div className="min-w-0">
            <TabsContent value="overview" className="flex flex-col gap-4 pt-0">
              <section
                aria-labelledby="why-heading"
                className="rounded-lg border border-border bg-card p-5"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 id="why-heading" className="text-lg font-semibold">
                    Why it matched
                  </h2>
                  {match.aiChecked ? (
                    <AIBadge label="AI checked, reasons quote the notice" />
                  ) : (
                    <Badge>Score only, not AI checked</Badge>
                  )}
                </div>
                <FitBreakdown
                  items={BREAKDOWN_LABELS.map(([key, label]) => ({
                    label,
                    value: match.breakdown[key],
                  }))}
                />
                {match.aiChecked && !isPending ? (
                  <ul className="mt-4 flex flex-col gap-3">
                    {match.reasons.map((reason, index) => {
                      const passageId = reason.passageId;
                      return (
                        <li key={passageId ?? index} className="text-base">
                          {reason.text}{' '}
                          {passageId === null ? null : (
                            <CitationChip
                              index={index + 1}
                              href={`#${passageId}`}
                              onClick={(event) => {
                                event.preventDefault();
                                openPassage(passageId);
                              }}
                            />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-4 text-sm text-ink-muted">
                    Reasons appear for matches that the AI has checked.
                  </p>
                )}
                <p className="mt-3 text-xs text-ink-muted">
                  Scored against {profile.name}, version {profile.version}.
                </p>
              </section>

              <section
                aria-labelledby="summary-heading"
                className="rounded-lg border border-border bg-card p-5"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 id="summary-heading" className="text-lg font-semibold">
                    Summary
                  </h2>
                  <AIBadge />
                </div>
                {isPending || tender.summary === null ? (
                  <PartialNotice />
                ) : (
                  <>
                    <p className="text-base">{tender.summary}</p>
                    <dl className="mt-4 grid gap-4 sm:grid-cols-3">
                      <div>
                        <dt className="text-sm text-ink-muted">Estimated value</dt>
                        <dd className="font-semibold">{formatEurFull(tender.valueEur)}</dd>
                      </div>
                      <div>
                        <dt className="text-sm text-ink-muted">Duration</dt>
                        <dd className="font-semibold">{tender.duration}</dd>
                      </div>
                      <div>
                        <dt className="text-sm text-ink-muted">Award criteria</dt>
                        <dd className="font-semibold">{tender.awardCriteria}</dd>
                      </div>
                    </dl>
                  </>
                )}
              </section>

              <section
                aria-labelledby="req-heading"
                className="rounded-lg border border-border bg-card p-5"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 id="req-heading" className="text-lg font-semibold">
                    Requirements checklist
                  </h2>
                  {isPending ? null : (
                    <p className="text-sm text-ink-muted">
                      {counts.met} met, {counts.unclear} unclear, {counts.notMet} not met
                    </p>
                  )}
                </div>
                {isPending ? (
                  <PartialNotice>Requirements pending</PartialNotice>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {requirements.map((requirement, index) => (
                      <RequirementItem
                        key={requirement.id}
                        status={requirement.state}
                        requirement={requirement.text}
                        source={requirement.note}
                        citation={index + 1}
                        onCitationClick={(event) => {
                          event.preventDefault();
                          if (requirement.passageId) openPassage(requirement.passageId);
                        }}
                      />
                    ))}
                  </ul>
                )}
              </section>
            </TabsContent>
            <TabsContent value="ask" forceMount className="pt-0 data-[state=inactive]:hidden">
              <AskTab
                tender={tender}
                passages={passages}
                highlightedId={highlightedId}
                onHighlight={setHighlightedId}
              />
            </TabsContent>
            <TabsContent value="decide" className="pt-0">
              <DecideTab tenderId={tender.id} assist={assist} isPending={isPending} />
            </TabsContent>
            <TabsContent value="activity" className="pt-0">
              <ActivityTab tenderId={tender.id} />
            </TabsContent>
          </div>

          <aside aria-label="Key facts and actions" className="flex flex-col gap-4">
            <section
              aria-labelledby="facts-heading"
              className="rounded-lg border border-border bg-card p-4"
            >
              <h2 id="facts-heading" className="sr-only">
                Key facts
              </h2>
              <dl className="flex flex-col gap-3 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Deadline</dt>
                  <dd className="text-right font-medium">{formatDate(tender.deadline)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-muted">Time left</dt>
                  <dd>
                    <DeadlineChip daysLeft={daysLeft} />
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Value</dt>
                  <dd className="text-right font-mono">{formatEurFull(tender.valueEur)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Lots</dt>
                  <dd className="font-mono">{tender.lots}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">TED number</dt>
                  <dd className="font-mono">{tender.tedNumber}</dd>
                </div>
                <div className="flex flex-col gap-1">
                  <dt className="text-ink-muted">CPV</dt>
                  <dd className="flex flex-wrap gap-1">
                    {tender.cpv.map((cpv) => (
                      <CpvTag key={cpv.code} code={cpv.code} label={cpv.label} />
                    ))}
                  </dd>
                </div>
              </dl>
            </section>
            <section
              aria-labelledby="track-heading"
              className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
            >
              <h2 id="track-heading" className="text-base font-semibold">
                Track
              </h2>
              {pipelineItem ? (
                <>
                  <div className="flex flex-col gap-1">
                    <span id="stage-label" className="text-sm text-ink-muted">
                      Stage
                    </span>
                    <Select
                      value={pipelineItem.stage}
                      onValueChange={(value) =>
                        moveItem(pipelineItem.id, value as PipelineStage, Number.MAX_SAFE_INTEGER)
                      }
                    >
                      <SelectTrigger aria-labelledby="stage-label">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PIPELINE_STAGES.map((stage) => (
                          <SelectItem key={stage} value={stage}>
                            {stageLabel(stage)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span id="assignee-label" className="text-sm text-ink-muted">
                      Assignee
                    </span>
                    <Select
                      value={pipelineItem.assigneeId ?? UNASSIGNED}
                      onValueChange={(value) =>
                        assign(pipelineItem.id, value === UNASSIGNED ? null : value)
                      }
                    >
                      <SelectTrigger aria-labelledby="assignee-label">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                        {USERS.map((user) => (
                          <SelectItem key={user.id} value={user.id}>
                            {user.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              ) : (
                <p className="text-sm text-ink-muted">
                  Save this tender to set a stage and an assignee.
                </p>
              )}
            </section>
            <section
              aria-labelledby="similar-heading"
              className="rounded-lg border border-border bg-card p-4"
            >
              <h2 id="similar-heading" className="mb-2 text-base font-semibold">
                Similar tenders
              </h2>
              {similar.length === 0 ? (
                <p className="text-sm text-ink-muted">No similar open tenders.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {similar.map((other) => (
                    <li key={other.id}>
                      <Link
                        href={`/app/tenders/${other.id}`}
                        className="text-sm text-accent hover:underline"
                      >
                        {other.title}, {other.buyer.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      </Tabs>
    </div>
  );
}
