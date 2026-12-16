import type React from "react";
import { createContext, useContext } from "react";
import type { StyleDrawSlots } from "./draw-slots.js";
import type { StyleStage } from "./stage.js";
import type { MotionManifest, MotionShotProps, StyleManifest } from "./types.js";

export interface StyleRegistryEntry {
  manifest: StyleManifest;
  drawSlots?: StyleDrawSlots;
  stage?: StyleStage;
  module?: Record<string, unknown>;
}

export interface MotionRegistryEntry {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  component: React.FC<MotionShotProps<any>>;
  manifest: MotionManifest;
}

/**
 * Dependency-inversion container injected by the generated Remotion bundle entry.
 * Keeps `@vimo-kit/runtime` 100% decoupled from `@vimo-kit/library`.
 */
export interface LibraryBindings {
  styles: Record<string, StyleRegistryEntry>;
  motions: Record<string, MotionRegistryEntry>;
  sandboxModules: Record<string, unknown>;
}

export const EMPTY_LIBRARY_BINDINGS: LibraryBindings = {
  styles: {},
  motions: {},
  sandboxModules: {},
};

const LibraryBindingsContext = createContext<LibraryBindings>(EMPTY_LIBRARY_BINDINGS);
export const LibraryBindingsProvider = LibraryBindingsContext.Provider;

export function useLibraryBindings(): LibraryBindings {
  return useContext(LibraryBindingsContext);
}
