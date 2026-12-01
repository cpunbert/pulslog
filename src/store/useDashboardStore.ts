import { create } from 'zustand';
import type {
  AnomalyAlert,
  BrushRange,
  EventRecord,
  SseConnectionState,
  StatusFilter,
  TimeWindow,
} from '@/src/types/telemetry';

interface DashboardState {
  window: TimeWindow;
  service: string;
  liveMode: boolean;
  sseState: SseConnectionState;
  lastUpdatedAt: string | null;
  brushRange: BrushRange | null;
  endpointFilter: string;
  statusFilter: StatusFilter;
  traceQuery: string;
  logPage: number;
  selectedEvent: EventRecord | null;
  recentAlerts: AnomalyAlert[];
  backendOffline: boolean;
  simulatorFeedback: string | null;

  setWindow: (window: TimeWindow) => void;
  setService: (service: string) => void;
  setLiveMode: (live: boolean) => void;
  setSseState: (state: SseConnectionState) => void;
  setLastUpdatedAt: (ts: string) => void;
  setBrushRange: (range: BrushRange | null) => void;
  setEndpointFilter: (endpoint: string) => void;
  setStatusFilter: (status: StatusFilter) => void;
  setTraceQuery: (query: string) => void;
  setLogPage: (page: number) => void;
  setSelectedEvent: (event: EventRecord | null) => void;
  pushAlerts: (alerts: AnomalyAlert[]) => void;
  clearAlerts: () => void;
  setBackendOffline: (offline: boolean) => void;
  setSimulatorFeedback: (msg: string | null) => void;
  resetLogFilters: () => void;
}

export const useDashboardStore = create<DashboardState>((set) => ({
  window: '1h',
  service: 'all',
  liveMode: true,
  sseState: 'connecting',
  lastUpdatedAt: null,
  brushRange: null,
  endpointFilter: '',
  statusFilter: 'all',
  traceQuery: '',
  logPage: 1,
  selectedEvent: null,
  recentAlerts: [],
  backendOffline: false,
  simulatorFeedback: null,

  setWindow: (window) =>
    set({
      window,
      brushRange: null,
      logPage: 1,
    }),

  setService: (service) =>
    set({
      service,
      logPage: 1,
    }),

  setLiveMode: (liveMode) =>
    set({
      liveMode,
      sseState: liveMode ? 'connecting' : 'paused',
    }),

  setSseState: (sseState) => set({ sseState }),

  setLastUpdatedAt: (lastUpdatedAt) => set({ lastUpdatedAt }),

  setBrushRange: (brushRange) =>
    set({
      brushRange,
      logPage: 1,
    }),

  setEndpointFilter: (endpointFilter) =>
    set({
      endpointFilter,
      logPage: 1,
    }),

  setStatusFilter: (statusFilter) =>
    set({
      statusFilter,
      logPage: 1,
    }),

  setTraceQuery: (traceQuery) =>
    set({
      traceQuery,
      logPage: 1,
    }),

  setLogPage: (logPage) => set({ logPage }),

  setSelectedEvent: (selectedEvent) => set({ selectedEvent }),

  pushAlerts: (alerts) =>
    set((state) => {
      const existingBuckets = new Set(state.recentAlerts.map((a) => `${a.bucket}:${a.reason}`));
      const fresh = alerts.filter((a) => !existingBuckets.has(`${a.bucket}:${a.reason}`));
      if (fresh.length === 0) return state;
      return {
        recentAlerts: [...fresh, ...state.recentAlerts].slice(0, 6),
      };
    }),

  clearAlerts: () => set({ recentAlerts: [] }),

  setBackendOffline: (backendOffline) => set({ backendOffline }),

  setSimulatorFeedback: (simulatorFeedback) => set({ simulatorFeedback }),

  resetLogFilters: () =>
    set({
      brushRange: null,
      endpointFilter: '',
      statusFilter: 'all',
      traceQuery: '',
      logPage: 1,
    }),
}));
