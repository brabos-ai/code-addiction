export type DocsSectionId =
  | "about"
  | "install"
  | "setup"
  | "commands"
  | "flows"
  | "scenarios"
  | "features"
  | "agent-mode"
  | "plugins"
  | "providers";

export interface VideoEpisode {
  ep: number;
  id: string;
  duration: string;
  primarySection: DocsSectionId;
  compactSections: DocsSectionId[];
}

export const PLAYLIST_ID = "PLVMuVuT9VWCI";
export const PLAYLIST_URL = `https://www.youtube.com/playlist?list=${PLAYLIST_ID}`;

export const episodes: VideoEpisode[] = [
  {
    ep: 1,
    id: "bhAUQi8zfOM",
    duration: "1:43",
    primarySection: "about",
    compactSections: [],
  },
  {
    ep: 2,
    id: "hvdAmV3lBac",
    duration: "1:33",
    primarySection: "install",
    compactSections: ["setup", "providers"],
  },
  {
    ep: 3,
    id: "5YoY7InLtM0",
    duration: "1:35",
    primarySection: "flows",
    compactSections: [],
  },
  {
    ep: 4,
    id: "3L6TyS-gW0I",
    duration: "1:35",
    primarySection: "flows",
    compactSections: [],
  },
  {
    ep: 5,
    id: "X40RRixlu6E",
    duration: "1:32",
    primarySection: "scenarios",
    compactSections: ["commands"],
  },
  {
    ep: 6,
    id: "hxevRRKAfh8",
    duration: "1:35",
    primarySection: "features",
    compactSections: ["plugins"],
  },
  {
    ep: 7,
    id: "FxoB6IMLW2M",
    duration: "1:33",
    primarySection: "agent-mode",
    compactSections: [],
  },
  {
    ep: 8,
    id: "V3KPH59-6nA",
    duration: "1:32",
    primarySection: "agent-mode",
    compactSections: [],
  },
];

const totalSeconds = episodes.reduce((sum, ep) => {
  const [m, s] = ep.duration.split(":").map(Number);
  return sum + m * 60 + s;
}, 0);

const totalDuration = `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;

export const SERIES_META = {
  language: "en-US",
  captionsAvailable: true,
  episodeCount: episodes.length,
  totalDuration,
  approxMinutes: Math.round(totalSeconds / 60),
} as const;

export function getEpisodeThumbnailUrl(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export function getEpisodeEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&cc_load_policy=1&rel=0`;
}

export function getEpisodeYouTubeUrl(ep: Pick<VideoEpisode, "ep" | "id">): string {
  return `https://www.youtube.com/watch?v=${ep.id}&list=${PLAYLIST_ID}&index=${ep.ep}`;
}

export function getPrimaryEpisodesForSection(sectionId: DocsSectionId): VideoEpisode[] {
  return episodes.filter((ep) => ep.primarySection === sectionId);
}

export function getCompactEpisodesForSection(sectionId: DocsSectionId): VideoEpisode[] {
  return episodes.filter((ep) => ep.compactSections.includes(sectionId));
}
