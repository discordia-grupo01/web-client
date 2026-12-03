import { MessageCircle } from "lucide-react";

/** Lista de mensajes directos sin conversaciones todavia. */
export function DmListEmpty() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="bg-surface-input flex size-12 items-center justify-center rounded-2xl">
        <MessageCircle size={22} className="text-content-subtle" />
      </div>
      <p className="text-content-subtle text-xs leading-relaxed">
        Cuando hables con alguien, tus conversaciones van a aparecer acá.
      </p>
    </div>
  );
}
