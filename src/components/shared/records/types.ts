/** Screens shown to both a student (their own record) and a parent (one child's record). */
export interface RecordViewProps {
  url: string;
  subtitle: string;
  /** Shown when there is nothing to list yet. */
  emptyText: string;
}
