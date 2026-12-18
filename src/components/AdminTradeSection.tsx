import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export function AdminTradeSection({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="space-y-4">
      <h2>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" className="h-auto w-full justify-between gap-3 whitespace-normal px-0 py-2 text-left text-base sm:text-xl font-bold hover:bg-transparent hover:text-primary">
            <span className="min-w-0">{title}</span>
            <ChevronDown aria-hidden="true" className={`shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
          </Button>
        </CollapsibleTrigger>
      </h2>
      <CollapsibleContent forceMount hidden={!open} className="space-y-4">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}