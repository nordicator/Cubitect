"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useCubitectStore } from "@/lib/store";

export function AIChat() {
  const [prompt, setPrompt] = useState("");
  const { setBase64Schematic, isGenerating, setIsGenerating } = useCubitectStore();

  const handleGenerate = async () => {
    if (!prompt) return;
    
    setIsGenerating(true);
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      
      const data = await response.json();
      if (data.base64Schematic) {
        setBase64Schematic(data.base64Schematic);
      }
    } catch (error) {
      console.error("Error generating structure:", error);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <aside className="w-80 border-l flex flex-col shrink-0 bg-background">
      <div className="p-4 border-b font-semibold text-sm">AI Assistant</div>
      
      <div className="flex-1 p-4 overflow-y-auto flex flex-col gap-4">
        {isGenerating && (
          <div className="bg-secondary p-3 rounded-lg text-sm animate-pulse">
            Generating real schematic file...
          </div>
        )}
      </div>

      <div className="p-4 flex flex-col gap-2 border-t">
        <Textarea 
          placeholder="E.g., Build a stone archway..." 
          className="resize-none min-h-[80px]"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
        <Button className="w-full" onClick={handleGenerate} disabled={isGenerating}>
          {isGenerating ? "Generating..." : "Generate"}
        </Button>
      </div>
    </aside>
  );
}