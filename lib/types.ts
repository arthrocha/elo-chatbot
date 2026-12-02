export type Participant = {
  id: string;
  name: string;
  role: string;
  secure?: boolean;
  connections?: number;
  threads?: number[];
};
export type Frame = {
  version: number;
  type: string;
  sender: string;
  recipient: string;
  content: any;
  requestId: string;
  timestamp: string;
  historical?: boolean;
};
export type Snapshot = {
  participants: Participant[];
  threads: { id: number; alive: boolean }[];
  connections: number;
  messages: number;
  pending: number;
  uptime: number;
  events: { type: string; description: string; timestamp: string }[];
  recent: Frame[];
};
