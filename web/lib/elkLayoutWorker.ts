import ELK from 'elkjs/lib/elk.bundled.js';

export interface ElkInputNode {
  id: string;
  width: number;
  height: number;
  children?: ElkInputNode[];
}

export interface ElkInputEdge {
  id: string;
  sources: string[];
  targets: string[];
}

export interface ElkLayoutRequest {
  requestId: number;
  nodes: ElkInputNode[];
  edges: ElkInputEdge[];
}

export interface ElkLayoutResponse {
  requestId: number;
  positions: Record<string, { x: number; y: number }>;
  error?: string;
}

const elk = new ELK();

function collectPositions(
  node: { id?: string; x?: number; y?: number; children?: unknown[] },
  offsetX: number,
  offsetY: number,
  out: Record<string, { x: number; y: number }>
) {
  const x = (node.x ?? 0) + offsetX;
  const y = (node.y ?? 0) + offsetY;
  if (node.id && node.id !== 'root') {
    out[node.id] = { x, y };
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectPositions(child as { id?: string; x?: number; y?: number; children?: unknown[] }, x, y, out);
    }
  }
}

self.onmessage = async (event: MessageEvent<ElkLayoutRequest>) => {
  if (event.origin && event.origin !== self.location.origin) {
    return;
  }
  const { requestId, nodes, edges } = event.data;
  try {
    const layout = await elk.layout({
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': 'RIGHT',
        'elk.spacing.nodeNode': '28',
        'elk.layered.spacing.nodeNodeBetweenLayers': '76',
        'elk.edgeRouting': 'ORTHOGONAL',
        'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      },
      children: nodes,
      edges,
    });
    const positions: Record<string, { x: number; y: number }> = {};
    collectPositions(layout, 0, 0, positions);
    self.postMessage({ requestId, positions } satisfies ElkLayoutResponse);
  } catch (err) {
    self.postMessage({
      requestId,
      positions: {},
      error: err instanceof Error ? err.message : 'ELK layout failed',
    } satisfies ElkLayoutResponse);
  }
};
