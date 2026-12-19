export type RecordRow = { id: number; [key: string]: string | number | boolean | null | undefined };
export interface PortfolioReport {
  holdings: RecordRow[];
  value: number;
  pnl: number;
  day_change: number;
}
