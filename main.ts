// Lanterndeep — entry program (Node 22, standard library only).
// The game is the static site under game/ (open game/index.html in a desktop
// browser; it plays offline). This program hands the entry in as the kit
// requires: it copies game/ and screenshots/ beside this file into /output
// and writes /output/dossier.json with buildDossier from the vendored
// make.fun library. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for
// /output:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DOSSIER_MAX_BYTES, type DossierCaps } from "./vendor/makefun-game.ts";

interface LevelSpec {
  id: number;
  roman: string;
  name: string;
  subtitle: string;
  cols: number;
  rows: number;
  shards: number;
  pulses: number;
  seed: number;
  description: string;
}

interface ControlSpec {
  input: string;
  action: string;
  details: string;
}

interface GameDossier {
  title: string;
  shortTitle: string;
  tagline: string;
  genre: string;
  theme: string;
  version: string;
  entryPoint: string;
  runtime: {
    platform: string;
    offlineCapable: boolean;
    networkRequests: number;
    externalAssets: string[];
    canvasResolution: {
      width: number;
      height: number;
    };
  };
  gameplay: {
    premise: string;
    objective: string;
    coreLoop: string[];
    mechanics: {
      name: string;
      summary: string;
    }[];
  };
  levels: LevelSpec[];
  controls: ControlSpec[];
  audio: {
    engine: string;
    synthesizedEffects: string[];
  };
  architecture: {
    file: string;
    responsibility: string;
  }[];
  generatedAt: string;
}

const LEVELS: LevelSpec[] = [
  {
    id: 1,
    roman: "I",
    name: "Tidegate Vestibule",
    subtitle: "Shallow Flooded Halls",
    cols: 13,
    rows: 11,
    shards: 3,
    pulses: 4,
    seed: 104729,
    description:
      "An introductory sunken chamber where gentle currents wash over mossy flagstones and three ember shards rest in nearby alcoves."
  },
  {
    id: 2,
    roman: "II",
    name: "Barnacle Cloister",
    subtitle: "Drowned Abbey Walkways",
    cols: 17,
    rows: 13,
    shards: 4,
    pulses: 3,
    seed: 224737,
    description:
      "Longer stone corridors encrusted with sea-moss branch into deceptive dead ends guarding four warm embers."
  },
  {
    id: 3,
    roman: "III",
    name: "Sunken Scriptorium",
    subtitle: "Vault of Sea-Charts",
    cols: 21,
    rows: 15,
    shards: 5,
    pulses: 3,
    seed: 350377,
    description:
      "A sprawling labyrinth of submerged archives requiring careful parchment cartography and disciplined use of reveal pulses."
  },
  {
    id: 4,
    roman: "IV",
    name: "Abyssal Aqueduct",
    subtitle: "Deep Cistern Channels",
    cols: 25,
    rows: 17,
    shards: 6,
    pulses: 2,
    seed: 479909,
    description:
      "Beyond the reach of a single viewport, this vast drowned conduit demands memory, navigation, and nerve with only two pulses."
  },
  {
    id: 5,
    roman: "V",
    name: "Belltower Vault",
    subtitle: "Heart of the Lanterndeep",
    cols: 29,
    rows: 19,
    shards: 8,
    pulses: 2,
    seed: 611953,
    description:
      "The deepest sanctuary of the sunken maze, concealing eight ember shards across winding stone galleries."
  }
];

const CONTROLS: ControlSpec[] = [
  {
    input: "WASD / Arrow Keys",
    action: "Move Lantern-Bearer",
    details: "Step smoothly through corridors; holding a key moves continuously and cancels click auto-pathing."
  },
  {
    input: "Left Click (Maze or Minimap)",
    action: "Auto-Pathfind",
    details: "Computes the shortest BFS route across explored corridors and walks automatically to the chosen tile."
  },
  {
    input: "Space",
    action: "Reveal Pulse",
    details: "Emits a bioluminescent shockwave that pierces stone walls, briefly illuminating hidden dead ends and charting them onto the parchment minimap."
  },
  {
    input: "R",
    action: "Restart Stage",
    details: "Resets the current depth with fresh timer, steps, fog of war, ember shards, and pulse charges."
  },
  {
    input: "M",
    action: "Mute / Unmute Audio",
    details: "Toggles procedural WebAudio sound effects."
  },
  {
    input: "Enter",
    action: "Confirm / Advance",
    details: "Starts the expedition from the cover screen or descends to the next depth on stage clear."
  }
];

const dossier: GameDossier = {
  title: "Lanterndeep — The Sunken Maze",
  shortTitle: "Lanterndeep",
  tagline: "Carry warm ember light through drowned stone halls and unseal the cyan gate.",
  genre: "Top-Down Exploration & Atmospheric Maze Puzzle",
  theme: "Deep-Sea Cartography & Parchment Lantern Exploration",
  version: "1.0.0",
  entryPoint: "game/index.html",
  runtime: {
    platform: "Desktop Chrome (local file:// static HTML + Classic JS)",
    offlineCapable: true,
    networkRequests: 0,
    externalAssets: [],
    canvasResolution: {
      width: 1280,
      height: 800
    }
  },
  gameplay: {
    premise:
      "You are a Lantern Night-Walker descending into five flooded stone labyrinths. Only your flickering brass lantern pushes back the abyssal gloom.",
    objective:
      "Explore dead ends to recover every Ember Shard, unsealing the ornate Cyan Exit Gate, then reach the portal to descend deeper.",
    coreLoop: [
      "Navigate damp stone corridors illuminated by a warm, line-of-sight lantern aura.",
      "Chart discovered corridors dynamically onto the aged parchment minimap.",
      "Locate and collect all Ember Shards concealed in maze dead ends.",
      "Trigger limited Reveal Pulses to pierce through walls and scout distant alcoves.",
      "Once the final shard unseals the Cyan Exit Gate, follow its beacon to clear the depth."
    ],
    mechanics: [
      {
        name: "Lantern Line-of-Sight & Fog of War",
        summary:
          "Tiles transition from uncharted abyssal sea-grid to moonlit explored stone and warm flickering lantern glow."
      },
      {
        name: "Dead-End Ember Shards",
        summary:
          "Shards are distributed across distinct dead ends using farthest-point sampling for balanced exploration."
      },
      {
        name: "Bioluminescent Reveal Pulse",
        summary:
          "A finite sonar-light pulse expands across stone walls, briefly illuminating concealed passages and recording them on the parchment chart."
      },
      {
        name: "Parchment Cartography Minimap",
        summary:
          "A dedicated nautical parchment folio fills in live as you explore, marking ink walls, discovered shards, your lantern, and the sealed/unlocked exit."
      },
      {
        name: "Click-to-Move BFS Pathfinding",
        summary:
          "Clicking any explored tile on the main viewport or parchment minimap plots a dotted golden route and guides your explorer automatically."
      }
    ]
  },
  levels: LEVELS,
  controls: CONTROLS,
  audio: {
    engine: "Procedural WebAudio API Synthesizer (zero audio files)",
    synthesizedEffects: [
      "Damp stone footsteps with subtle pitch variance",
      "Ascending crystalline Ember Shard collection chimes",
      "Deep resonant sonar Reveal Pulse wave",
      "Cyan Exit Gate unsealing harmonic chord",
      "Stage clear and final victory nautical fanfares",
      "Soft wall-bump thud and parchment UI clicks"
    ]
  },
  architecture: [
    {
      file: "game/index.html",
      responsibility: "Offline entry point, responsive 1280x800 stage framing, and classic script loading."
    },
    {
      file: "game/src/rng.js",
      responsibility: "Deterministic Mulberry32 seeded pseudo-random number generator."
    },
    {
      file: "game/src/maze.js",
      responsibility: "5-level progression config, carved maze generation, dead-end shard distribution, line-of-sight visibility, and BFS pathfinding."
    },
    {
      file: "game/src/audio.js",
      responsibility: "Zero-asset WebAudio procedural sound synthesizer and mute state."
    },
    {
      file: "game/src/render.js",
      responsibility: "1280x800 HiDPI Canvas renderer with procedural parchment textures, deep-sea masonry lighting, minimap, HUD, banners, and cover/summary overlays."
    },
    {
      file: "game/src/main.js",
      responsibility: "Game state machine, smooth tile interpolation, keyboard & click-pathing input, particle systems, and animation loop."
    }
  ],
  generatedAt: new Date().toISOString()
};

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

writeFileSync(join(out, "dossier.json"), buildDossier(out, caps));
console.log(
  `Lanterndeep handed in: "${dossier.title}" (${dossier.levels.length} levels), ` +
    `dossier written to ${join(out, "dossier.json")} (cap ${DOSSIER_MAX_BYTES} bytes)`
);
