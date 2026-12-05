import { create } from 'zustand';
import { MemoryGraphResponse } from './types';

export type GraphDensityMode = 'aggregated' | 'expanded';

interface MemoryGraphState {
  graph: MemoryGraphResponse | null;
  loading: boolean;
  error: string | null;
  selectedSessionId: string | null;
  kindFilter: string;
  densityMode: GraphDensityMode;
  collapsedClusters: Record<string, boolean>;
  selectedNodeId: string | null;
  replayStep: number | null;
  positionCache: Record<string, Record<string, { x: number; y: number }>>;
  layoutVersion: number;

  setGraph: (graph: MemoryGraphResponse | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setSelectedSessionId: (sessionId: string | null) => void;
  setKindFilter: (kind: string) => void;
  setDensityMode: (mode: GraphDensityMode) => void;
  toggleCluster: (clusterKind: string) => void;
  setSelectedNodeId: (nodeId: string | null) => void;
  setReplayStep: (step: number | null) => void;
  cachePositions: (cacheKey: string, positions: Record<string, { x: number; y: number }>) => void;
  resetLayout: (cacheKey?: string) => void;
}

export const useMemoryGraphStore = create<MemoryGraphState>((set) => ({
  graph: null,
  loading: true,
  error: null,
  selectedSessionId: null,
  kindFilter: 'all',
  densityMode: 'aggregated',
  collapsedClusters: {},
  selectedNodeId: null,
  replayStep: null,
  positionCache: {},
  layoutVersion: 0,

  setGraph: (graph) => set({ graph }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),
  setSelectedSessionId: (selectedSessionId) =>
    set({ selectedSessionId, selectedNodeId: null, replayStep: null }),
  setKindFilter: (kindFilter) => set({ kindFilter, selectedNodeId: null }),
  setDensityMode: (densityMode) => set({ densityMode, selectedNodeId: null }),
  toggleCluster: (clusterKind) =>
    set((state) => ({
      collapsedClusters: {
        ...state.collapsedClusters,
        [clusterKind]: !state.collapsedClusters[clusterKind],
      },
    })),
  setSelectedNodeId: (selectedNodeId) => set({ selectedNodeId }),
  setReplayStep: (replayStep) => set({ replayStep }),
  cachePositions: (cacheKey, positions) =>
    set((state) => ({
      positionCache: {
        ...state.positionCache,
        [cacheKey]: positions,
      },
    })),
  resetLayout: (cacheKey) =>
    set((state) => {
      if (!cacheKey) {
        return { positionCache: {}, layoutVersion: state.layoutVersion + 1 };
      }
      const next = { ...state.positionCache };
      delete next[cacheKey];
      return { positionCache: next, layoutVersion: state.layoutVersion + 1 };
    }),
}));
