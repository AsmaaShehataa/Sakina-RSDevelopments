"use client";
import { useCallback, useMemo, useState } from "react";
import { Excalidraw, useHandleLibrary } from "@excalidraw/excalidraw";

const STORAGE_KEY = "sakinah.excalidraw.library";

const libraryAdapter = {
  async load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { libraryItems: [] as any[] };
      const parsed = JSON.parse(raw);
      return { libraryItems: parsed.libraryItems ?? (Array.isArray(parsed) ? parsed : []) };
    } catch {
      return { libraryItems: [] as any[] };
    }
  },
  async save(libraryData: { libraryItems: readonly any[] }) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(libraryData));
  },
};

type SceneInit = {
  elements?: readonly any[];
  appState?: Record<string, any>;
  files?: Record<string, any>;
};

export type WhiteboardExcalidrawProps = {
  langCode: string;
  viewModeEnabled: boolean;
  initialData: SceneInit;
  onChange: (elements: readonly any[], appState: Record<string, any>, files: Record<string, any>) => void;
  onApi?: (api: any) => void;
};

export function WhiteboardExcalidraw({ langCode, viewModeEnabled, initialData, onChange, onApi }: WhiteboardExcalidrawProps) {
  const [api, setApi] = useState<any>(null);

  const bindApi = useCallback(
    (next: any) => {
      setApi(next);
      onApi?.(next);
    },
    [onApi],
  );

  useHandleLibrary({
    excalidrawAPI: api,
    adapter: libraryAdapter,
    validateLibraryUrl: (libraryUrl) => {
      try {
        const host = new URL(libraryUrl).hostname;
        return host === "libraries.excalidraw.com" || host.endsWith(".excalidraw.com");
      } catch {
        return false;
      }
    },
  });

  const init = useMemo(
    () => ({
      elements: (initialData.elements as any[]) ?? [],
      appState: {
        viewBackgroundColor: "#f1f3f5",
        gridSize: 20,
        ...(initialData.appState ?? {}),
        collaborators: new Map(),
      },
      files: (initialData.files as any) ?? {},
      scrollToContent: true,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- remount via parent key when board changes
    [],
  );

  return (
    <Excalidraw
      langCode={langCode as any}
      viewModeEnabled={viewModeEnabled}
      zenModeEnabled={false}
      gridModeEnabled
      theme="light"
      UIOptions={{
        canvasActions: {
          loadScene: false,
          saveToActiveFile: false,
          toggleTheme: false,
        },
      }}
      initialData={init}
      excalidrawAPI={bindApi}
      onChange={(elements, appState, files) => {
        onChange(elements, appState as any, files as any);
      }}
    />
  );
}

/** Parse a downloaded `.excalidrawlib` / library JSON and merge into the open board library. */
export async function importExcalidrawLibraryFile(api: any, file: File) {
  const text = await file.text();
  const data = JSON.parse(text);
  const libraryItems = data?.libraryItems ?? (Array.isArray(data) ? data : null);
  if (!libraryItems?.length) throw new Error("No library items in that file.");
  await api.updateLibrary({
    libraryItems,
    merge: true,
    openLibraryMenu: true,
    defaultStatus: "published",
  });
}
