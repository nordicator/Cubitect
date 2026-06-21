import { ScrollArea } from "@/components/ui/scroll-area";

export function StructureExplorer() {
    return (
        <aside className="w-64 border-r flex flex-col bg-muted/10 shrink-0">
            <div className="p-4 border-b font-semibold text-sm">
                Structures & compositions
            </div>
            <ScrollArea className="flex-1">
                <div className="p-4 flex flex-col gap-2 text-sm">
                <div className="p-2 bg-secondary/50 rounded-md cursor-pointer hover:bg-secondary">Main Keep</div>
                <div className="p-2 cursor-pointer hover:bg-secondary/50 rounded-md">Outer Wall (North)</div>
                <div className="p-2 cursor-pointer hover:bg-secondary/50 rounded-md">BlackSmith</div>
                </div>
            </ScrollArea>
        </aside>
    );
}