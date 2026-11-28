import { createFileRoute } from "@tanstack/react-router";
import Game from "../game/Game";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "LOOP BREAKER — Time-loop 3D runner" },
      { name: "description", content: "Escape a 20-second time loop at the rally while a DCP who remembers your last route hunts you down." },
      { property: "og:title", content: "LOOP BREAKER" },
      { property: "og:description", content: "A cinematic 3D time-loop survival runner." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Game,
});
