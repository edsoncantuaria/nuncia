import type { Attempt, Status } from '../lib/model';

export interface Proof {
  id: string;
  type: string;
  status: Status;
  nextAt: number | null;
  createdAt: number;
  demo: boolean;
  expiresAt: number;
  destination: { name: string; url: string };
  attempts: Attempt[];
  digest: string;
  signed: { timestamp: number; signature: string } | null;
}
