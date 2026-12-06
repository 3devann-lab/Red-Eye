export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  icon: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first-flight", title: "Wheels Up", desc: "Complete your first flight.", icon: "plane" },
  { id: "equator", title: "Line Crosser", desc: "Cross the equator.", icon: "equator" },
  { id: "dateline", title: "Time Traveller", desc: "Cross the International Date Line.", icon: "clock" },
  { id: "sunrise", title: "Dawn Patrol", desc: "Fly through a sunrise.", icon: "sunrise" },
  { id: "ultra", title: "Ultra Long-Haul", desc: "Fly 10,000 km in a single flight.", icon: "route" },
  { id: "continents", title: "Globetrotter", desc: "Land on all six inhabited continents.", icon: "globe" },
  { id: "sunset", title: "Golden Hour", desc: "Watch the sun set from your window.", icon: "sunset" },
  { id: "arctic", title: "Polar Route", desc: "Cross the Arctic Circle.", icon: "snow" },
  { id: "photographer", title: "Window Photographer", desc: "Take 10 photos out the window.", icon: "camera" },
  { id: "sightseer", title: "Sightseer", desc: "Spot 25 different landmarks.", icon: "eye" },
  { id: "nap", title: "Forty Winks", desc: "Take a nap mid-flight.", icon: "moon" },
  { id: "foodie", title: "Chicken or Pasta?", desc: "Enjoy 5 in-flight meals.", icon: "meal" },
  { id: "nightowl", title: "Night Owl", desc: "Watch for an hour at real-time speed.", icon: "owl" },
  { id: "redeye", title: "The Red Eye", desc: "Take off late at night and land in the morning.", icon: "eye-red" },
  { id: "fleet", title: "Fleet Collector", desc: "Fly all three aircraft types.", icon: "fleet" },
  { id: "frequent", title: "Frequent Flyer", desc: "Complete 10 flights.", icon: "stamp" },
];

export const ACHIEVEMENT_BY_ID: Record<string, AchievementDef> = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
