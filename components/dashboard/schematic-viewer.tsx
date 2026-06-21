"use client";

import { useEffect, useRef, useState } from "react";
import { useCubitectStore } from "@/lib/store";
import { renderSchematic, type SchematicHandles } from "@enginehub/schematicwebviewer";

export function SchematicViewer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<SchematicHandles | null>(null);
  const { base64Schematic } = useCubitectStore();
  
  const [isViewerLoading, setIsViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !base64Schematic) return;

    let isMounted = true;
    setIsViewerLoading(true);
    setViewerError(null);

    const loadViewer = async () => {
      try {
        viewerRef.current?.destroy();
        viewerRef.current = null;

        viewerRef.current = await renderSchematic(canvasRef.current!, base64Schematic, {
          renderArrow: true,
          renderBars: true,
          orbit: false,
          antialias: true,
          backgroundColor: "transparent",
          getClientJarUrl: async () => "/client.jar",
        });
        
        if (isMounted) setIsViewerLoading(false);
      } catch (error) {
        console.error("Viewer error:", error);
        if (isMounted) {
          setViewerError(String(error));
          setIsViewerLoading(false);
        }
      }
    };

    loadViewer();

    return () => {
      isMounted = false;
      viewerRef.current?.destroy();
      viewerRef.current = null;
    };
  }, [base64Schematic]);

  return (
    <main className="flex-1 flex flex-col relative bg-zinc-950/5">

      
      <div className="flex-1 flex items-center justify-center m-4 rounded-lg overflow-hidden border-2 border-muted bg-zinc-900/10 relative">
        
        {!base64Schematic && (
          <p className="text-muted-foreground text-sm absolute">
            Type a prompt and click Generate to load a mock schematic.
          </p>
        )}

        {isViewerLoading && (
          <div className="absolute z-20 bg-background/80 px-6 py-4 border rounded-lg shadow-lg flex flex-col items-center gap-3">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            <div className="text-center">
              <p className="text-sm font-semibold">Loading 3D Viewer...</p>
            </div>
          </div>
        )}

        {viewerError && (
          <div className="absolute z-20 bg-destructive/10 text-destructive p-4 rounded-md border border-destructive max-w-md text-center">
            <p className="font-bold">Failed to load 3D viewer</p>
            <p className="text-xs mt-1 text-muted-foreground">{viewerError}</p>
          </div>
        )}

        <canvas 
          ref={canvasRef} 
          width={800} 
          height={600} 
          className={`w-full h-full object-contain cursor-move ${!base64Schematic ? 'hidden' : ''}`} 
        />
      </div>
    </main>
  );
}