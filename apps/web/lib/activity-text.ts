import type { PipelineActivityDto } from '@noticelens/shared';
import { stageLabel } from '@/lib/format';

export function describeActivity(event: PipelineActivityDto): string {
  switch (event.kind) {
    case 'created':
      return 'saved this tender to the pipeline';
    case 'stage_changed':
      return event.from && event.to
        ? `moved it from ${stageLabel(event.from)} to ${stageLabel(event.to)}`
        : 'changed its stage';
    case 'moved':
      return event.to ? `reordered it in ${stageLabel(event.to)}` : 'reordered it';
    case 'assigned':
      return event.assignee ? `assigned it to ${event.assignee.name}` : 'removed the assignee';
    case 'comment':
      return 'commented';
  }
}
