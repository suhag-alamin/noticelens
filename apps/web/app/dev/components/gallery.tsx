'use client';

import * as React from 'react';
import { Logo } from '@/components/brand/logo';
import { PlanCard } from '@/components/tl/plan-card';
import { AIBadge } from '@/components/tl/ai-badge';
import { CitationChip } from '@/components/tl/citation-chip';
import { CountryFlag } from '@/components/tl/country-flag';
import { CpvTag } from '@/components/tl/cpv-tag';
import { DeadlineChip } from '@/components/tl/deadline-chip';
import { FitBreakdown } from '@/components/tl/fit-breakdown';
import { RequirementItem } from '@/components/tl/requirement-item';
import { ScoreBadge } from '@/components/tl/score-badge';
import { StatTile } from '@/components/tl/stat-tile';
import { PLANS } from '@/components/marketing/plans';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Stepper } from '@/components/ui/stepper';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="mb-12">
      <h2 className="mb-4 border-b border-border pb-2 text-lg font-semibold">{title}</h2>
      <div className="flex flex-wrap items-start gap-4">{children}</div>
    </section>
  );
}

export function ComponentGallery() {
  const { toast } = useToast();
  return (
    <>
      <Group title="Logo">
        <Logo variant="lockup" />
        <Logo variant="mark" />
      </Group>

      <Group title="Button">
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
        <Button variant="link">Link</Button>
        <Button size="sm">Small</Button>
        <Button size="lg">Large</Button>
        <Button disabled>Disabled</Button>
      </Group>

      <Group title="Input, Textarea, Select">
        <div className="flex w-72 flex-col gap-1.5">
          <Label htmlFor="g-input">Default</Label>
          <Input id="g-input" placeholder="Company name" />
        </div>
        <div className="flex w-72 flex-col gap-1.5">
          <Label htmlFor="g-input-invalid">Invalid</Label>
          <Input id="g-input-invalid" aria-invalid defaultValue="not an email" />
        </div>
        <div className="flex w-72 flex-col gap-1.5">
          <Label htmlFor="g-input-disabled">Disabled</Label>
          <Input id="g-input-disabled" disabled defaultValue="Locked" />
        </div>
        <div className="flex w-72 flex-col gap-1.5">
          <Label htmlFor="g-textarea">Textarea</Label>
          <Textarea id="g-textarea" placeholder="Describe your company" />
        </div>
        <div className="flex w-72 flex-col gap-1.5">
          <Label htmlFor="g-select">Select</Label>
          <Select>
            <SelectTrigger id="g-select">
              <SelectValue placeholder="Choose a country" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="de">Germany</SelectItem>
              <SelectItem value="nl">Netherlands</SelectItem>
              <SelectItem value="fr">France</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Group>

      <Group title="Checkbox, Switch">
        <div className="flex items-center gap-2">
          <Checkbox id="g-cb-off" />
          <Label htmlFor="g-cb-off">Unchecked</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="g-cb-on" defaultChecked />
          <Label htmlFor="g-cb-on">Checked</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="g-cb-dis" disabled />
          <Label htmlFor="g-cb-dis">Disabled</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="g-sw-off" />
          <Label htmlFor="g-sw-off">Off</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="g-sw-on" defaultChecked />
          <Label htmlFor="g-sw-on">On</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="g-sw-dis" disabled />
          <Label htmlFor="g-sw-dis">Disabled</Label>
        </div>
      </Group>

      <Group title="Tabs">
        <Tabs defaultValue="overview" className="w-full max-w-lg">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="ask">Ask</TabsTrigger>
            <TabsTrigger value="decide">Decide</TabsTrigger>
          </TabsList>
          <TabsContent value="overview">Summary, fit breakdown and checklist.</TabsContent>
          <TabsContent value="ask">Chat with the notice.</TabsContent>
          <TabsContent value="decide">Bid or no-bid.</TabsContent>
        </Tabs>
      </Group>

      <Group title="Dialog, Sheet, Dropdown, Tooltip, Toast">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="secondary">Open dialog</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Dismiss this match?</DialogTitle>
              <DialogDescription>
                It moves to Dismissed and stays out of your digest.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="secondary">Cancel</Button>
              </DialogClose>
              <Button variant="danger">Dismiss</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="secondary">Open sheet</Button>
          </SheetTrigger>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Edit alert</SheetTitle>
              <SheetDescription>Choose when to get the digest.</SheetDescription>
            </SheetHeader>
          </SheetContent>
        </Sheet>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary">Open menu</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>Workspace</DropdownMenuLabel>
            <DropdownMenuItem>Settings</DropdownMenuItem>
            <DropdownMenuItem>Billing</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem>Sign out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="secondary">Hover or focus me</Button>
          </TooltipTrigger>
          <TooltipContent>Short explanation</TooltipContent>
        </Tooltip>
        <Button variant="secondary" onClick={() => toast({ title: 'Saved', tone: 'success' })}>
          Success toast
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            toast({
              title: 'Could not save',
              description: 'Try again in a moment.',
              tone: 'danger',
            })
          }
        >
          Error toast
        </Button>
      </Group>

      <Group title="Badge">
        <Badge>Neutral</Badge>
        <Badge variant="accent">Accent</Badge>
        <Badge variant="success">Success</Badge>
        <Badge variant="warning">Warning</Badge>
        <Badge variant="danger">Danger</Badge>
        <Badge variant="outline">Outline</Badge>
      </Group>

      <Group title="Card">
        <Card className="w-80">
          <CardHeader>
            <CardTitle>Card title</CardTitle>
            <CardDescription>Supporting text.</CardDescription>
          </CardHeader>
          <CardContent>Content area.</CardContent>
        </Card>
      </Group>

      <Group title="Table">
        <div className="w-full max-w-xl">
          <Table aria-label="Sample buyers">
            <TableHeader>
              <TableRow>
                <TableHead>Buyer</TableHead>
                <TableHead>Country</TableHead>
                <TableHead>Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>Stadt Leipzig</TableCell>
                <TableCell>DE</TableCell>
                <TableCell className="font-mono">180k</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Gemeente Utrecht</TableCell>
                <TableCell>NL</TableCell>
                <TableCell className="font-mono">240k</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </Group>

      <Group title="Skeleton, Avatar, Progress">
        <div className="flex w-64 flex-col gap-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-10 w-full" />
        </div>
        <Avatar>
          <AvatarFallback>AB</AvatarFallback>
        </Avatar>
        <div className="flex w-64 flex-col gap-3">
          <Progress value={0} aria-label="Usage empty" />
          <Progress value={45} aria-label="Usage half" />
          <Progress value={100} aria-label="Usage full" />
        </div>
      </Group>

      <Group title="Stepper">
        <Stepper
          className="w-full max-w-2xl"
          current={1}
          steps={[
            { label: 'Workspace' },
            { label: 'Company profile' },
            { label: 'Preferences' },
            { label: 'Alerts' },
          ]}
        />
      </Group>

      <Group title="EmptyState">
        <EmptyState
          className="w-full max-w-md"
          title="No matches yet"
          description="Matching runs as soon as your profile is saved. Check back in a few minutes."
          action={<Button variant="secondary">Edit profile</Button>}
        />
      </Group>

      <Group title="ScoreBadge">
        <ScoreBadge score={91} />
        <ScoreBadge score={68} />
        <ScoreBadge score={32} />
        <ScoreBadge score={91} size="lg" />
        <ScoreBadge
          score={74}
          breakdown={[
            { label: 'Semantic match', value: 80 },
            { label: 'CPV match', value: 70 },
          ]}
        />
      </Group>

      <Group title="DeadlineChip">
        <DeadlineChip daysLeft={19} />
        <DeadlineChip daysLeft={2} />
        <DeadlineChip daysLeft={1} />
        <DeadlineChip daysLeft={0} />
        <DeadlineChip daysLeft={-3} />
      </Group>

      <Group title="CountryFlag, CpvTag, AIBadge, CitationChip">
        <CountryFlag code="DE" />
        <CountryFlag code="NL" showCode={false} />
        <CpvTag code="72212000" />
        <CpvTag code="72413000" label="Website design" />
        <AIBadge />
        <p className="text-base">
          Offers close on 9 December <CitationChip index={1} />.
        </p>
      </Group>

      <Group title="StatTile">
        <dl className="grid w-full max-w-2xl gap-3 sm:grid-cols-3">
          <StatTile label="New matches" value="12" hint="Since yesterday" />
          <StatTile label="Closing in 14 days" value="5" />
          <StatTile label="Match precision" value="0.00" isSample />
        </dl>
      </Group>

      <Group title="FitBreakdown">
        <FitBreakdown
          className="w-full max-w-md"
          items={[
            { label: 'Semantic match', value: 94 },
            { label: 'CPV match', value: 62 },
            { label: 'Country', value: 100 },
            { label: 'Value range', value: 35 },
          ]}
        />
      </Group>

      <Group title="RequirementItem">
        <ul className="flex w-full max-w-xl flex-col gap-3">
          <RequirementItem
            status="met"
            requirement="Three comparable projects"
            source="List projects since 2021."
            citation={1}
          />
          <RequirementItem status="unclear" requirement="ISO 27001 certificate" />
          <RequirementItem
            status="not-met"
            requirement="Local office in Sweden"
            source="A site visit is required."
            citation={3}
          />
        </ul>
      </Group>

      <Group title="PlanCard">
        <div className="grid w-full gap-5 lg:grid-cols-3">
          {PLANS.map((plan) => (
            <PlanCard key={plan.name} plan={plan} isHighlighted={plan.name === 'Pro'} />
          ))}
        </div>
      </Group>
    </>
  );
}
