export type Severity = 'stop' | 'warn' | 'note';
export type IssueKind = 'fault' | 'quality' | 'parts' | 'safety';
export type Role = 'manager' | 'shift_lead' | 'operator';

export interface MemberRef {
  id: number;
  name: string;
  initials: string;
  role: Role;
}

export interface Me {
  user: { name: string; email: string };
  member: MemberRef;
  real_member: MemberRef;
  workspace: { id: number; name: string; plant: string; timezone: string; is_example: boolean; station_count: number };
  view_as: MemberRef[] | null;
}

export interface ShiftDefJson {
  id: number;
  name: string;
  starts_at: string;
  ends_at: string;
}

export interface TrailStep {
  label: string;
  n: number;
  note: string;
}

export interface EntryActionJson {
  id: number;
  action_id: number;
  text: string;
  owner: string;
  due: string;
  status: 'open' | 'done';
  carried: number;
  label: string;
  trail: TrailStep[];
}

export interface Chart {
  kind: 'torque' | 'stops' | 'cycle';
  label: string;
  unit: string;
  bad: 'below' | 'above';
  from: string;
  to: string;
  threshold: number;
  points: { at: string; value: number }[];
  shifts: { label: string; start: string; end: string }[];
  out_for_shifts: number;
}

export interface IssueInfo {
  title: string;
  kind: IssueKind;
  ref: string;
  detail: string;
  safety: string;
  subline: string;
}

export interface Entry {
  id: number;
  station: number;
  code: string;
  issue: IssueInfo;
  severity: Severity;
  summary: string;
  actions: EntryActionJson[];
  max_carried: number;
  if_then: { if: string; then: string }[];
  chart: Chart | null;
  opened: boolean;
  read_back: { text: string; by: string; at: string } | null;
  corrections: { id: number; text: string; by: string; at: string }[];
}

export interface HandoverHead {
  id: number;
  status: 'draft' | 'submitted' | 'acknowledged';
  shift: { name: string; date: string; label: string };
  next_shift: { name: string; date: string; label: string };
  window: { start: string; end: string };
  from: MemberRef;
  to: MemberRef | null;
  submitted_at: string | null;
  acknowledged_at: string | null;
  late: boolean;
  content_hash: string | null;
  prev_hash: string | null;
  entries?: number;
  corrections?: number;
}

export interface StationJson {
  number: number;
  zone: string;
  code: string;
  name: string;
  entry_id: number | null;
  severity: Severity | null;
  occupied: boolean;
}

export interface ConsoleData {
  handover: HandoverHead;
  workspace: { id: number; name: string; plant: string; timezone: string; station_count: number };
  shifts: ShiftDefJson[];
  me: MemberRef & { can_acknowledge: boolean; is_author: boolean };
  stations: StationJson[];
  entries: Entry[];
  progress: { opened: number; total: number; unread: string[]; missing_read_back: string[] };
  seal: { by: MemberRef; at: string; hash: string; chain_count: number } | null;
}

export interface PlantAction {
  id: number;
  text: string;
  owner_id: number | null;
  owner: string;
  due: string;
  status: 'open' | 'done';
  carried: number;
  label: string;
  done_at: string | null;
}

export interface PlantIssue {
  issue_id: number;
  station: number;
  zone: string;
  code: string;
  issue: IssueInfo;
  severity: Severity;
  summary: string;
  actions: PlantAction[];
  done_actions: PlantAction[];
  if_then: { if: string; then: string }[];
}

export interface PlantData {
  issues: PlantIssue[];
  stations: { number: number; zone: string; code: string; name: string }[];
  team: MemberRef[];
  draft: { id: number; shift: string; date: string; from: MemberRef } | null;
  slot: { shift: string; date: string; next: string; label: string };
}

export interface Insights {
  most_carried: { action_id: number; text: string; station: string; issue: string; times: number; status: string }[];
  time_to_close: { severity: Severity; hours: number | null; count: number }[];
  late: { id: number; label: string; minutes_late: number; by: string }[];
  late_count: number;
  sealed_count: number;
  open_actions: number;
  median_wait_minutes: number | null;
  read_back: { stop_total: number; stop_with: number; warn_total: number; warn_with: number };
}
