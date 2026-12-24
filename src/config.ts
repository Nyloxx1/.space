export type SocialPlatform =
  | "discord"
  | "steam"
  | "github"
  | "spotify"
  | "youtube"
  | "twitch"
  | "mail"
  | "link";

export interface SocialLink {
  label: string;
  platform: SocialPlatform;
  url: string;
  handle: string;
}

export interface Game {
  title: string;
  mark: string;
  accent: string;
  image?: string;
  icon?: string;
}

export interface AppConnection {
  name: string;
  mark: string;
  description: string;
  handle: string;
  url: string;
}

export interface Project {
  name: string;
  description: string;
  icon: string;
  image?: string;
  technologies: string[];
  status: "In progress" | "Live" | "On hold";
  repository: string;
  website?: string;
}

export interface Spec {
  category: string;
  name: string;
  detail: string;
  icon: string;
}

export const profile = {
  username: "alex",
  displayName: "Alex",
  profileImage: "/images/alex-profile.jpg",
  biography:
    "Just someone interested in technology, gaming and creating things.",
  location: "",
  availability: "Around",
  statusMessage: "probably tinkering with something",
  accentColor: "#a99af7",
  socialLinks: [
    { label: "Discord", platform: "discord", url: "", handle: "Add your profile" },
    { label: "Steam", platform: "steam", url: "", handle: "Add your profile" },
    { label: "GitHub", platform: "github", url: "", handle: "Add your profile" },
    { label: "Spotify", platform: "spotify", url: "", handle: "Add your profile" },
    { label: "YouTube", platform: "youtube", url: "", handle: "Add your profile" },
    { label: "Twitch", platform: "twitch", url: "", handle: "Add your profile" },
  ] satisfies SocialLink[],
  about: {
    introduction:
      "A curious mind with too many tabs open. I like figuring out how things work, making small ideas real, and finding one more song for the playlist.",
    interests: ["Building things", "Games with friends", "Good playlists", "Tech rabbit holes"],
    favourites: [
      { label: "Comfort game", value: "Something co-op" },
      { label: "Best kind of day", value: "No plans, good music" },
      { label: "Current rabbit hole", value: "How the internet works" },
    ],
    facts: [
      "I will absolutely read the settings menu.",
      "One more match is rarely just one more match.",
      "There is probably a playlist for this.",
    ],
    goals: ["Ship a tiny project", "Learn by making", "Keep a creative streak"],
    personality: ["Curious by default", "Low-key competitive", "Night owl energy"],
  },
  games: [
    { title: "Aimlabs", mark: "AIM", accent: "#8fc9bd" },
    { title: "Battlefield 6", mark: "BF6", accent: "#d59c74" },
    { title: "Boxel 3D", mark: "B3D", accent: "#e68ba8" },
    { title: "Brawlhalla", mark: "BR", accent: "#dbc16d" },
    { title: "Counter-Strike 2", mark: "CS2", accent: "#df9c74", icon: "/images/games/counterstrike.svg" },
    { title: "GeoGuessr", mark: "GEO", accent: "#82bca5" },
    { title: "Once Human", mark: "OH", accent: "#7fb8bc" },
    { title: "The Crew Motorfest", mark: "CM", accent: "#e3c36c" },
    { title: "Skull and Bones", mark: "S&B", accent: "#d49a80" },
    { title: "Grand Theft Auto V", mark: "GTA V", accent: "#a7bd74" },
    { title: "HITMAN World of Assassination", mark: "HIT", accent: "#c75d69" },
    { title: "Revolution Idle", mark: "RI", accent: "#a88dd4" },
    { title: "Sandboxels", mark: "SBX", accent: "#a5c26f" },
    { title: "Steam Engine Simulator", mark: "SES", accent: "#a9b5b8" },
    { title: "Tom Clancy's Rainbow Six Siege", mark: "R6", accent: "#c8a05e" },
    { title: "Trackmania", mark: "TM", accent: "#6ac9c4" },
    { title: "FPV SkyDive", mark: "FPV", accent: "#83a9e3" },
    { title: "skate.", mark: "sk.", accent: "#d18f74" },
    { title: "Fall Guys", mark: "FG", accent: "#dc8ab4" },
    { title: "Rocket League", mark: "RL", accent: "#79b8f5", image: "/images/rocket-league.svg" },
    { title: "Fortnite", mark: "FN", accent: "#739fe7", icon: "/images/games/fortnite.svg" },
    { title: "VALORANT", mark: "V", accent: "#de7277", icon: "/images/games/valorant.svg" },
    { title: "Roblox Player", mark: "R", accent: "#bbbbc9", icon: "/images/games/roblox.svg" },
    { title: "Roblox Studio", mark: "RS", accent: "#b1a3e6", icon: "/images/games/robloxstudio.svg" },
    { title: "Minecraft", mark: "MC", accent: "#a6ca8b", image: "/images/minecraft.svg" },
  ] satisfies Game[],
  connections: [
    { name: "Steam", mark: "ST", description: "Game profile and library", handle: "", url: "" },
    { name: "Epic Games", mark: "EP", description: "Epic account profile", handle: "", url: "" },
    { name: "Riot Games", mark: "RG", description: "VALORANT / Riot profile", handle: "", url: "" },
    { name: "Ubisoft Connect", mark: "UB", description: "Ubisoft player profile", handle: "", url: "" },
    { name: "EA app", mark: "EA", description: "EA player profile", handle: "", url: "" },
    { name: "Rockstar Games", mark: "RS", description: "Rockstar Social Club", handle: "", url: "" },
    { name: "Roblox", mark: "RB", description: "Roblox profile", handle: "", url: "" },
    { name: "Microsoft / Xbox", mark: "X", description: "Xbox player profile", handle: "", url: "" },
  ] satisfies AppConnection[],
  gamingMilestones: [
    "First tournament or rank goal — add your milestone",
    "Favourite co-op memory — add a story",
    "Best personal clip — link it here",
  ],
  music: {
    spotifyUrl: "",
    currentlyListening: {
      title: "Add the song you're listening to",
      artist: "Manually updated · no live Spotify data",
    },
    listeningNote: "A personal playlist, always a work in progress.",
    artists: ["Your favourite artist", "Another on-repeat name", "One to discover"],
    songs: [
      { title: "A song on repeat", artist: "Your soundtrack goes here" },
      { title: "A late-night favourite", artist: "Add the artist" },
      { title: "Instant mood lift", artist: "Add the artist" },
    ],
    albums: ["An all-time favourite", "The album you never skip", "A recent discovery"],
    playlists: [
      { title: "the usual rotation", note: "For whatever the day turns into.", url: "" },
      { title: "late night loading screen", note: "A few softer sounds.", url: "" },
      { title: "one more match", note: "Queue up, settle in.", url: "" },
    ],
  },
  setup: [
    { category: "Processor", name: "Intel Core i5-11400F", detail: "6 cores · 12 threads", icon: "cpu" },
    { category: "Graphics", name: "Gigabyte GTX 980 Ti Windforce", detail: "6 GB GDDR5", icon: "gpu" },
    { category: "Memory", name: "16 GB", detail: "System memory", icon: "memory" },
    { category: "Motherboard", name: "Gigabyte Z590", detail: "Intel 500 series", icon: "board" },
    { category: "Keyboard", name: "Add your keyboard", detail: "Tell me what you type on", icon: "keyboard" },
    { category: "Mouse", name: "Add your mouse", detail: "Your daily driver", icon: "mouse" },
    { category: "Headphones", name: "Add your headphones", detail: "For games and good audio", icon: "headphones" },
    { category: "Monitor", name: "Add your monitor", detail: "Resolution · refresh rate", icon: "monitor" },
    { category: "Peripherals", name: "Add other gear", detail: "Desk extras and accessories", icon: "sparkles" },
  ] satisfies Spec[],
  projects: [
    {
      name: "A little corner online",
      description:
        "This personal site: a home for the things I like, the things I make, and whatever I'm into lately.",
      icon: "✳",
      image: "",
      technologies: ["React", "TypeScript", "CSS"],
      status: "In progress",
      repository: "",
    },
    {
      name: "Your next idea",
      description:
        "A spot reserved for the next experiment. Replace this card with something you've made.",
      icon: "↗",
      image: "",
      technologies: ["Your stack", "Your idea"],
      status: "On hold",
      repository: "",
    },
    {
      name: "Something shipped",
      description:
        "Add a project description, a repository, and an optional live preview when it is ready.",
      icon: "⌘",
      image: "",
      technologies: ["Add a technology"],
      status: "Live",
      repository: "",
      website: "",
    },
  ] satisfies Project[],
  currently: [
    { label: "Playing", value: "Rocket League", icon: "gamepad" },
    { label: "Listening to", value: "Whatever fits the moment", icon: "music" },
    { label: "Working on", value: "This little corner of the internet", icon: "code" },
    { label: "Interested in", value: "Ideas that turn into things", icon: "sparkles" },
  ],
};

export type ProfileData = typeof profile;
