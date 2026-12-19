export type NodeKind = "function" | "method" | "class" | "module";
export type Confidence = "exact" | "likely" | "unresolved";

export interface GraphNode {
  id: string;
  name: string;
  kind: NodeKind;
  file: string;
  line: number;
  parent: string | null;
}

export interface GraphEdge {
  caller_id: string;
  callee_id: string;
  confidence: Confidence;
  line: number;
}

export interface Graph {
  repo: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  stats: { files: number; functions: number; edges: number; unresolved: number; ms: number };
}

export interface ApiError {
  error: "too_large" | "not_found" | "not_python" | "timeout" | string;
  message: string;
}
