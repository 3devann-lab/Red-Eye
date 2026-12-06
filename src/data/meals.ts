export type MealKind = "breakfast" | "lunch" | "dinner" | "supper" | "snack";

export interface MealOption {
  id: string;
  name: string;
  desc: string;
  icon: "bowl" | "plate" | "cup" | "bento" | "croissant" | "noodles";
}

const BASE: Record<MealKind, MealOption[]> = {
  breakfast: [
    { id: "omelette", name: "Herb omelette", desc: "With roast tomato, hash brown and a warm roll", icon: "plate" },
    { id: "pancakes", name: "Buttermilk pancakes", desc: "Berry compote, maple syrup, yoghurt", icon: "plate" },
    { id: "congee", name: "Chicken congee", desc: "Silky rice porridge, ginger and spring onion", icon: "bowl" },
  ],
  lunch: [
    { id: "chicken", name: "Lemon herb chicken", desc: "Crushed potatoes, green beans, brownie", icon: "plate" },
    { id: "pasta", name: "Penne arrabbiata", desc: "Tomato, chilli, parmesan, garden salad", icon: "bowl" },
    { id: "salad", name: "Grain bowl", desc: "Quinoa, roast squash, feta, pomegranate", icon: "bowl" },
  ],
  dinner: [
    { id: "chicken", name: "Chicken or...", desc: "Braised chicken with buttery mash and gravy", icon: "plate" },
    { id: "pasta", name: "...pasta", desc: "Three-cheese tortellini in a creamy sauce", icon: "bowl" },
    { id: "curry", name: "Vegetable curry", desc: "Fragrant rice, dal, mango chutney", icon: "bowl" },
  ],
  supper: [
    { id: "soup", name: "Tomato soup & toastie", desc: "A warm cheese toastie, perfect before sleep", icon: "bowl" },
    { id: "noodles", name: "Cup noodles", desc: "The classic midnight snack from the galley", icon: "noodles" },
    { id: "tea", name: "Chamomile & cookies", desc: "Herbal tea and two shortbread biscuits", icon: "cup" },
  ],
  snack: [
    { id: "pretzels", name: "Pretzels & a drink", desc: "Salty pretzels and something fizzy", icon: "cup" },
    { id: "sandwich", name: "Turkey sandwich", desc: "On sourdough, with an apple", icon: "plate" },
    { id: "icecream", name: "Ice cream", desc: "A little tub of vanilla, wooden spoon", icon: "cup" },
  ],
};

const REGIONAL: Record<string, Partial<Record<MealKind, MealOption>>> = {
  JP: {
    dinner: { id: "bento", name: "Teriyaki salmon bento", desc: "Rice, pickles, tamagoyaki and miso soup", icon: "bento" },
    breakfast: { id: "washoku", name: "Japanese breakfast", desc: "Grilled fish, rice, miso and pickles", icon: "bento" },
    lunch: { id: "soba", name: "Cold soba", desc: "Buckwheat noodles with dashi dipping sauce", icon: "noodles" },
  },
  KR: { dinner: { id: "bibimbap", name: "Bibimbap", desc: "Rice, vegetables, beef and gochujang", icon: "bowl" } },
  CN: { dinner: { id: "noodle", name: "Braised beef noodles", desc: "Star anise broth and bok choy", icon: "noodles" } },
  HK: { dinner: { id: "noodle", name: "Wonton noodles", desc: "Shrimp wontons in a clear broth", icon: "noodles" } },
  IN: { dinner: { id: "biryani", name: "Chicken biryani", desc: "Saffron rice, raita, gulab jamun", icon: "bowl" } },
  TH: { dinner: { id: "greencurry", name: "Thai green curry", desc: "Jasmine rice and Thai basil", icon: "bowl" } },
  SG: { dinner: { id: "laksa", name: "Laksa", desc: "Coconut curry noodle soup", icon: "noodles" } },
  FR: { dinner: { id: "boeuf", name: "Boeuf bourguignon", desc: "With gratin dauphinois and a cheese course", icon: "plate" } },
  IT: { dinner: { id: "risotto", name: "Mushroom risotto", desc: "Porcini, parmesan, tiramisù for dessert", icon: "bowl" } },
  GB: { breakfast: { id: "fullenglish", name: "Full English", desc: "Sausage, beans, egg, mushroom and toast", icon: "plate" } },
  US: { lunch: { id: "burger", name: "Cheeseburger", desc: "With kettle chips and a cookie", icon: "plate" } },
  MX: { dinner: { id: "enchiladas", name: "Enchiladas verdes", desc: "Chicken, salsa verde, black beans", icon: "plate" } },
  AE: { dinner: { id: "mezze", name: "Arabic mezze", desc: "Hummus, mutabbal, lamb kofta, flatbread", icon: "plate" } },
  TR: { dinner: { id: "kebab", name: "Lamb kebab", desc: "Bulgur pilaf, ezme salad, baklava", icon: "plate" } },
  AU: { breakfast: { id: "avotoast", name: "Smashed avo", desc: "On sourdough, with a flat white", icon: "plate" } },
  BR: { dinner: { id: "feijoada", name: "Feijoada", desc: "Black bean stew, rice, farofa", icon: "bowl" } },
};

export function mealKindForHour(h: number, longFlight: boolean): MealKind {
  if (h >= 5 && h < 10.5) return "breakfast";
  if (h >= 10.5 && h < 15) return "lunch";
  if (h >= 15 && h < 17) return longFlight ? "dinner" : "snack";
  if (h >= 17 && h < 22) return "dinner";
  return "supper";
}

export function mealOptions(kind: MealKind, countryCode: string): MealOption[] {
  const opts = BASE[kind].slice();
  const regional = REGIONAL[countryCode]?.[kind];
  if (regional) opts[opts.length - 1] = regional;
  return opts;
}

export const MEAL_TITLES: Record<MealKind, string> = {
  breakfast: "Breakfast service",
  lunch: "Lunch service",
  dinner: "Dinner service",
  supper: "A light late supper",
  snack: "Drinks and snacks",
};
