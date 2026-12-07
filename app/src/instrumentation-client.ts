// Runs before the app hydrates. The pm-AMM SDK and Anchor use the global
// `Buffer` (Node API); browsers do not have it.
import { Buffer } from "buffer";

const g = globalThis as unknown as { Buffer?: unknown };
if (!g.Buffer) g.Buffer = Buffer;
