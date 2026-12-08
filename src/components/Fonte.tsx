import { useState } from "react";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Ícone "i" que mostra, ao passar o mouse ou tocar, de onde vem o dado ao lado. */
export function Fonte({ texto, className }: { texto: string; className?: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip open={aberto} onOpenChange={setAberto}>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={`Origem do dado: ${texto}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setAberto((v) => !v);
            }}
            className={cn(
              "inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full align-middle text-current opacity-60 outline-hidden transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring",
              className,
            )}
          >
            <Info className="size-3.5" aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs text-left text-xs leading-snug font-normal tracking-normal whitespace-normal normal-case">
          <span className="mb-0.5 block text-[10px] font-bold tracking-wider uppercase opacity-70">Origem do dado</span>
          {texto}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
