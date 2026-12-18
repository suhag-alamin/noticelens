'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, Bookmark, BookmarkCheck, ExternalLink } from 'lucide-react';
import type { TenderDetailDto } from '@noticelens/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AIBadge, FitBreakdown, ScoreBadge, getScoreBand } from '@/components/tl';
import { CitationChip } from '@/components/tl/citation-chip';
import { CountryFlag } from '@/components/tl/country-flag';
import { CpvTag } from '@/components/tl/cpv-tag';
import { DeadlineChip } from '@/components/tl/deadline-chip';
import { useActiveProfile } from '@/components/app/profile/use-active-profile';
import { BlockSkeleton } from '@/components/app/page-header';
import { ErrorState, PartialNotice } from '@/components/app/state/state-boundary';
import { useWorkspace } from '@/components/app/workspace-context';
import { daysLeft } from '@/lib/detail-view';
import { formatDate, formatEurFull, stageLabel } from '@/lib/format';
import { countryName, languageName } from '@/lib/mock/tenders';
import { ActivityTab } from './activity-tab';
import { AskTab } from './ask-tab';
import { ChecklistSection } from './checklist-section';
import { DecideTab } from './decide-tab';
import { PassagePanel } from './passage-panel';
import { SimilarRail } from './similar-rail';
import { useChat } from './use-chat';
import { useDetailActions, useTenderDetail, useTenderEvents } from './use-tender-detail';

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
  const { profile, isLoading: isProfileLoading } = useActiveProfile();
  const profileId = profile?.id ?? null;
  const query = useTenderDetail(tenderId, profileId);
  useTenderEvents(tenderId);

  if (isProfileLoading || query.isPending) return <DetailSkeleton />;
  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />;
  return (
    <DetailBody
      detail={query.data}
      profileId={profileId}
      profileName={profile ? `${profile.name}, version ${profile.version}` : null}
      initialTab={initialTab}
    />
  );
}

interface DetailBodyProps {
  detail: TenderDetailDto;
  profileId: string | null;
  profileName: string | null;
  initialTab: string;
}

function DetailBody({ detail, profileId, profileName, initialTab }: DetailBodyProps) {
  const { current } = useWorkspace();
  const { save } = useDetailActions(detail.tender.id, profileId);
  const chat = useChat(detail.tender.id);
  const { tender, match, pipeline } = detail;
  const canWrite = current.role !== 'viewer';
  const [tab, setTab] = React.useState<TabKey>(
    TABS.find((key) => key === initialTab) ?? 'overview',
  );
  const [highlightedId, setHighlightedId] = React.useState<string | null>(null);
  const [isOriginal, setIsOriginal] = React.useState(false);
  const isSummaryPending = tender.summary === null;

  const openPassage = (passageId: string) => {
    setTab('overview');
    setHighlightedId(null);
    window.requestAnimationFrame(() => setHighlightedId(passageId));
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
            {tender.language !== 'en' && detail.textOriginal ? (
              <button
                type="button"
                onClick={() => setIsOriginal((value) => !value)}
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
          {match ? (
            <span className="flex items-center gap-2">
              <ScoreBadge score={match.score} size="lg" />
              <span className="text-sm font-medium">{BAND_LABELS[getScoreBand(match.score)]}</span>
            </span>
          ) : null}
          {pipeline ? (
            <Button variant="secondary" asChild>
              <Link href="/app/pipeline">
                <BookmarkCheck aria-hidden /> In pipeline: {stageLabel(pipeline.stage)}
              </Link>
            </Button>
          ) : canWrite ? (
            <Button disabled={save.isPending} onClick={() => save.mutate()}>
              <Bookmark aria-hidden /> Save to pipeline
            </Button>
          ) : null}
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
                  {match?.aiChecked ? (
                    <AIBadge label="AI checked, reasons quote the notice" />
                  ) : (
                    <Badge>Score only, not AI checked</Badge>
                  )}
                </div>
                {match ? (
                  <>
                    <FitBreakdown
                      items={BREAKDOWN_LABELS.map(([key, label]) => ({
                        label,
                        value: match.breakdown[key],
                      }))}
                    />
                    {match.aiChecked ? (
                      <ul className="mt-4 flex flex-col gap-3">
                        {match.reasons.map((reason, index) => {
                          const passageId = reason.passageId;
                          return (
                            <li key={`${reason.text}-${index}`} className="text-base">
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
                    {profileName ? (
                      <p className="mt-3 text-xs text-ink-muted">Scored against {profileName}.</p>
                    ) : null}
                  </>
                ) : (
                  <p className="text-sm text-ink-muted">
                    This tender has no match for the selected profile.
                  </p>
                )}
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
                {isSummaryPending ? (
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
                        <dd className="font-semibold">{tender.duration ?? 'Not stated'}</dd>
                      </div>
                      <div>
                        <dt className="text-sm text-ink-muted">Award criteria</dt>
                        <dd className="font-semibold">{tender.awardCriteria ?? 'Not stated'}</dd>
                      </div>
                    </dl>
                  </>
                )}
              </section>

              <ChecklistSection
                requirements={detail.requirements}
                status={detail.checklistStatus}
                onOpenPassage={openPassage}
              />
              <PassagePanel
                passages={detail.passages}
                originalText={detail.textOriginal}
                isOriginal={isOriginal}
                highlightedId={highlightedId}
              />
            </TabsContent>
            <TabsContent value="ask" className="pt-0">
              <AskTab detail={detail} chat={chat} canAsk={canWrite} onOpenPassage={openPassage} />
            </TabsContent>
            <TabsContent value="decide" className="pt-0">
              <DecideTab
                detail={detail}
                profileId={profileId}
                canWrite={canWrite}
                onOpenPassage={openPassage}
              />
            </TabsContent>
            <TabsContent value="activity" className="pt-0">
              <ActivityTab itemId={pipeline?.itemId ?? null} canWrite={canWrite} />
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
                    <DeadlineChip daysLeft={daysLeft(tender.deadline)} />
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
            <SimilarRail tenderId={tender.id} />
          </aside>
        </div>
      </Tabs>
    </div>
  );
}
