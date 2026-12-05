import dagre from '@dagrejs/dagre';

export interface LayoutInputNode {
  id: string;
  width: number;
  height: number;
}

export interface LayoutInputEdge {
  id: string;
  source: string;
  target: string;
}

export interface DagreLayoutRequest {
  requestId: number;
  nodes: LayoutInputNode[];
  edges: LayoutInputEdge[];
}

export interface DagreLayoutResponse {
  requestId: number;
  positions: Record<string, { x: number; y: number }>;
  error?: string;
}

self.onmessage = (event: MessageEvent<DagreLayoutRequest>) => {
  if (event.origin && event.origin !== self.location.origin) {
    return;
  }
  const { requestId, nodes, edges } = event.data;
  try {
    const g = new dagre.graphlib.Graph({ multigraph: true });
    g.setGraph({
      rankdir: 'LR',
      nodesep: 28,
      ranksep: 76,
    });
    g.setDefaultEdgeLabel(() => ({}));

    for (const n of nodes) {
      g.setNode(n.id, { width: n.width, height: n.height });
    }
    for (const e of edges) {
      if (g.hasNode(e.source) && g.hasNode(e.target)) {
        g.setEdge(e.source, e.target, {}, e.id);
      }
    }

    dagre.layout(g);

    const positions: Record<string, { x: number; y: number }> = {};
    for (const n of nodes) {
      const laidOut = g.node(n.id);
      if (laidOut) {
        positions[n.id] = {
          x: laidOut.x - n.width / 2,
          y: laidOut.y - n.height / 2,
        };
      }
    }

    self.postMessage({ requestId, positions } satisfies DagreLayoutResponse);
  } catch (err) {
    self.postMessage({
      requestId,
      positions: {},
      error: err instanceof Error ? err.message : 'Dagre layout failed',
    } satisfies DagreLayoutResponse);
  }
};
