import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem  } from "@/components/ui/dropdown-menu";

export function Header() {
    return (
        <header className="flex items-center justify-between h-14 px-4 border-b shrink-0">
            <div className="flex items-center gap-4">
                <h1 className="font-bold text-xl tracking-tight">CUBITECT</h1>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm">
                         Project: Medieval Castle v2
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                        <DropdownMenuItem>Medieval Castle v2</DropdownMenuItem>
                        <DropdownMenuItem>Sci-Fi Base</DropdownMenuItem>
                        <DropdownMenuItem>+ new Project</DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
            <div>
                <Button size="sm" variant="default">Export Schematic</Button>
            </div>
        </header>
    );
}