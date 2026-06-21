import { Header } from "@/components/layout/header";
import { StructureExplorer } from "@/components/dashboard/structure-explorer";
import { SchematicViewer } from "@/components/dashboard/schematic-viewer";
import { AIChat } from "@/components/dashboard/ai-chat";

export default function CubitectDashboard() {
  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background text-foreground">
      <Header />
      <div className="flex flex-1 overflow-hidden">
        <StructureExplorer />
        <SchematicViewer />
        <AIChat />
      </div>
    </div>
  );
}

