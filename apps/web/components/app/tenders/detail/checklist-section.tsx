'use client';

import type { DetailChecklistStatus, DetailRequirementDto } from '@noticelens/shared';
import { RequirementItem } from '@/components/tl';
import { PartialNotice } from '@/components/app/state/state-boundary';
import { countRequirements } from '@/lib/detail-view';

interface ChecklistSectionProps {
  requirements: readonly DetailRequirementDto[];
  status: DetailChecklistStatus;
  onOpenPassage: (passageId: string) => void;
}

export function ChecklistSection({ requirements, status, onOpenPassage }: ChecklistSectionProps) {
  const counts = countRequirements(requirements);
  return (
    <section aria-labelledby="req-heading" className="rounded-lg border border-border bg-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="req-heading" className="text-lg font-semibold">
          Requirements checklist
        </h2>
        {status === 'ready' ? (
          <p className="text-sm text-ink-muted">
            {counts.met} met, {counts.unclear} unclear, {counts.notMet} not met
          </p>
        ) : null}
      </div>
      {requirements.length === 0 ? (
        <PartialNotice>
          {status === 'none' ? 'No requirements extracted yet' : 'Requirements pending'}
        </PartialNotice>
      ) : (
        <>
          {status === 'pending' ? (
            <PartialNotice>Checking requirements against your profile</PartialNotice>
          ) : null}
          <ul className="mt-2 flex flex-col gap-3">
            {requirements.map((requirement, index) => {
              const passageId = requirement.passageId;
              return (
                <RequirementItem
                  key={requirement.id}
                  status={requirement.state ?? 'unclear'}
                  requirement={requirement.text}
                  source={requirement.note ?? requirement.quote}
                  citation={index + 1}
                  onCitationClick={(event) => {
                    event.preventDefault();
                    if (passageId) onOpenPassage(passageId);
                  }}
                />
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
