export type LandmarkKind =
  | "mountain"
  | "volcano"
  | "range"
  | "desert"
  | "ice"
  | "water"
  | "canyon"
  | "island"
  | "city"
  | "wonder"
  | "forest"
  | "river";

export interface Landmark {
  id: string;
  name: string;
  kind: LandmarkKind;
  lat: number;
  lon: number;
  radiusKm: number;
  blurb: string;
  night?: boolean;
}

const L = (
  id: string,
  name: string,
  kind: LandmarkKind,
  lat: number,
  lon: number,
  radiusKm: number,
  blurb: string,
  night = false,
): Landmark => ({ id, name, kind, lat, lon, radiusKm, blurb, night });

export const LANDMARKS: Landmark[] = [
  L("fuji", "Mount Fuji", "volcano", 35.3606, 138.7274, 6, "Japan's sacred, near-perfect cone, 3,776 m tall."),
  L("everest", "Mount Everest", "mountain", 27.9881, 86.925, 25, "The roof of the world, 8,849 m above the sea."),
  L("himalaya", "The Himalaya", "range", 28.6, 84.0, 550, "A wall of ice and rock stretching 2,400 km."),
  L("k2", "K2 and the Karakoram", "mountain", 35.8825, 76.5133, 60, "The savage mountain, second highest on Earth."),
  L("tibet", "Tibetan Plateau", "range", 32.5, 88.0, 650, "A high, dry tableland averaging 4,500 m."),
  L("kailash", "Mount Kailash", "mountain", 31.0675, 81.3119, 10, "A lone holy peak that has never been climbed."),
  L("alps", "The Alps", "range", 46.4, 9.5, 280, "Glaciers, lakes and jagged peaks across eight countries."),
  L("montblanc", "Mont Blanc", "mountain", 45.8326, 6.8652, 12, "Western Europe's highest summit, 4,806 m."),
  L("pyrenees", "The Pyrenees", "range", 42.7, 0.7, 200, "The mountain border between France and Spain."),
  L("caucasus", "The Caucasus", "range", 43.0, 43.5, 260, "Between the Black and Caspian seas, home of Elbrus."),
  L("etna", "Mount Etna", "volcano", 37.751, 14.9934, 12, "Europe's most active volcano, often steaming."),
  L("vesuvius", "Mount Vesuvius", "volcano", 40.8224, 14.4289, 5, "The volcano that buried Pompeii, above the Bay of Naples."),
  L("teide", "Mount Teide", "volcano", 28.2724, -16.6425, 10, "Tenerife's volcano, rising from the Atlantic."),
  L("ararat", "Mount Ararat", "volcano", 39.7019, 44.2983, 12, "A snow-capped giant standing alone on the plain."),
  L("kilimanjaro", "Mount Kilimanjaro", "volcano", -3.0674, 37.3556, 15, "Africa's highest peak, glaciers near the equator."),
  L("table", "Table Mountain", "mountain", -33.9628, 18.4098, 6, "Cape Town's flat-topped backdrop, often under a tablecloth of cloud."),
  L("rainier", "Mount Rainier", "volcano", 46.8523, -121.7603, 10, "A glaciated giant floating above Seattle."),
  L("sthelens", "Mount St. Helens", "volcano", 46.1914, -122.1956, 6, "Its 1980 eruption tore open the north face."),
  L("shasta", "Mount Shasta", "volcano", 41.4092, -122.1949, 8, "A solitary snowy volcano in northern California."),
  L("denali", "Denali", "mountain", 63.0692, -151.007, 25, "North America's highest peak, 6,190 m."),
  L("rockies", "The Rocky Mountains", "range", 40.0, -106.0, 350, "The spine of North America."),
  L("popo", "Popocatépetl", "volcano", 19.0225, -98.6278, 10, "Smoking mountain watching over Mexico City."),
  L("cotopaxi", "Cotopaxi", "volcano", -0.6838, -78.4378, 10, "One of the highest active volcanoes in the world."),
  L("aconcagua", "Aconcagua and the Andes", "mountain", -32.6532, -70.0109, 60, "The highest mountain outside Asia, 6,961 m."),
  L("andes", "The Andes", "range", -16.0, -69.5, 650, "The longest continental mountain range on Earth."),
  L("aoraki", "Aoraki / Mount Cook", "mountain", -43.595, 170.1418, 30, "New Zealand's tallest peak above the Southern Alps."),
  L("fiordland", "Fiordland", "water", -45.4, 167.4, 100, "Deep fjords carved into New Zealand's southwest."),
  L("maunakea", "Mauna Kea", "volcano", 19.8207, -155.468, 20, "Measured from the sea floor, taller than Everest."),
  L("kilauea", "Kīlauea", "volcano", 19.4069, -155.2834, 15, "Hawaiʻi's restless volcano, glowing at night.", true),
  L("kamchatka", "Kamchatka volcanoes", "volcano", 55.0, 159.5, 380, "A peninsula of smoking volcanoes on the Pacific rim."),
  L("aleutians", "The Aleutian Islands", "island", 52.0, -175.0, 650, "A volcanic island arc reaching toward Asia."),
  L("agung", "Mount Agung", "volcano", -8.3433, 115.508, 12, "Bali's tallest and holiest volcano."),
  L("krakatoa", "Anak Krakatau", "volcano", -6.102, 105.423, 12, "The child of Krakatoa, rising from the Sunda Strait."),
  L("elbrus", "Mount Elbrus", "volcano", 43.3499, 42.4453, 12, "Europe's highest peak, twin snowy summits."),
  L("sahara", "The Sahara", "desert", 23.4, 13.0, 1400, "The largest hot desert, as big as the United States."),
  L("arabian", "The Empty Quarter", "desert", 20.0, 50.5, 450, "Rub' al Khali: an ocean of sand dunes."),
  L("gobi", "The Gobi Desert", "desert", 42.6, 103.5, 600, "Cold desert of rock and dunes across Mongolia and China."),
  L("taklamakan", "Taklamakan Desert", "desert", 38.9, 82.9, 450, "Shifting dunes ringed by the Silk Road oases."),
  L("atacama", "The Atacama", "desert", -24.5, -69.25, 350, "The driest non-polar place on Earth."),
  L("uyuni", "Salar de Uyuni", "desert", -20.1338, -67.4891, 70, "The world's largest salt flat, a giant white mirror."),
  L("namib", "The Namib", "desert", -24.75, 15.3, 250, "Red dunes running straight into the Atlantic."),
  L("kalahari", "The Kalahari", "desert", -23.0, 22.0, 450, "Red sand savanna across Botswana and Namibia."),
  L("outback", "The Australian Outback", "desert", -25.0, 132.0, 900, "Red earth all the way to the horizon."),
  L("uluru", "Uluru", "wonder", -25.3444, 131.0369, 10, "A sandstone monolith in the heart of Australia."),
  L("deathvalley", "Death Valley", "desert", 36.5054, -117.0794, 50, "Hottest, driest and lowest place in North America."),
  L("grandcanyon", "The Grand Canyon", "canyon", 36.0544, -112.1401, 70, "A mile deep, carved by the Colorado River."),
  L("monument", "Monument Valley", "canyon", 36.998, -110.098, 25, "Sandstone buttes rising from the desert floor."),
  L("saltlake", "Great Salt Lake", "water", 41.1, -112.6, 70, "A vast salty lake tinted pink and green."),
  L("yellowstone", "Yellowstone", "forest", 44.428, -110.5885, 60, "A supervolcano of geysers, hot springs and forest."),
  L("greatlakes", "The Great Lakes", "water", 45.5, -84.5, 450, "Five freshwater seas holding a fifth of Earth's lake water."),
  L("niagara", "Niagara Falls", "water", 43.0962, -79.0377, 8, "Where Lake Erie pours into Lake Ontario."),
  L("hudson", "Hudson Bay", "water", 60.0, -85.0, 500, "A giant inland sea, frozen much of the year."),
  L("baffin", "Baffin Island", "ice", 68.5, -70.5, 450, "Fjords and glaciers on Canada's largest island."),
  L("greenland", "The Greenland Ice Sheet", "ice", 72.0, -40.0, 800, "Ice up to 3 km thick, as far as the eye can see."),
  L("iceland", "Iceland", "island", 64.9, -18.6, 220, "Fire and ice in the middle of the North Atlantic."),
  L("vatnajokull", "Vatnajökull", "ice", 64.4, -16.8, 70, "Europe's largest glacier, hiding volcanoes beneath."),
  L("svalbard", "Svalbard", "ice", 78.5, 17.0, 220, "Arctic islands of glaciers and polar bears."),
  L("arctic", "The frozen Arctic Ocean", "ice", 85.0, 0.0, 900, "Sea ice drifting around the North Pole."),
  L("bering", "The Bering Strait", "water", 65.75, -168.75, 90, "Where Asia and North America almost touch."),
  L("baikal", "Lake Baikal", "water", 53.5, 108.2, 300, "The world's deepest and oldest lake."),
  L("siberia", "Siberian taiga", "forest", 62.0, 100.0, 1100, "The largest forest on the planet."),
  L("patagonia", "Patagonian Ice Field", "ice", -49.5, -73.4, 160, "Huge glaciers spilling off the southern Andes."),
  L("amazon", "The Amazon Rainforest", "forest", -3.4, -62.2, 900, "Rivers snaking through endless green."),
  L("iguazu", "Iguazú Falls", "water", -25.6953, -54.4367, 10, "Some 275 waterfalls on the Argentina-Brazil border."),
  L("titicaca", "Lake Titicaca", "water", -15.9, -69.33, 90, "The highest navigable lake in the world."),
  L("galapagos", "The Galápagos Islands", "island", -0.75, -90.5, 160, "Volcanic islands that inspired Darwin."),
  L("bahamas", "The Bahamas", "island", 24.25, -76.0, 260, "Turquoise shallows and white sand cays."),
  L("everglades", "The Everglades", "water", 25.29, -80.9, 60, "A slow river of grass at Florida's tip."),
  L("missdelta", "Mississippi River Delta", "river", 29.2, -89.3, 60, "A bird's-foot delta reaching into the Gulf."),
  L("victoria", "Victoria Falls", "water", -17.9243, 25.8572, 12, "The smoke that thunders, on the Zambezi."),
  L("okavango", "Okavango Delta", "river", -19.3, 22.9, 120, "A river that fans out and vanishes into the Kalahari."),
  L("nile", "The Nile Delta", "river", 30.9, 31.1, 110, "A green fan of farmland lit gold at night.", true),
  L("pyramids", "Pyramids of Giza", "wonder", 29.9792, 31.1342, 8, "The last standing wonder of the ancient world."),
  L("redsea", "The Red Sea", "water", 20.3, 38.5, 600, "A narrow sea of coral reefs between Africa and Arabia."),
  L("deadsea", "The Dead Sea", "water", 31.5, 35.5, 40, "The lowest point on land, 430 m below sea level."),
  L("gulf", "The Persian Gulf", "water", 26.9, 51.4, 400, "Shallow turquoise water and glittering coastlines.", true),
  L("caspian", "The Caspian Sea", "water", 41.7, 50.6, 500, "The largest lake on Earth."),
  L("aral", "The Aral Sea", "water", 45.0, 60.0, 150, "Once a great lake, now mostly a desert of salt."),
  L("threegorges", "The Three Gorges", "river", 30.82, 111.0, 60, "The Yangtze winding between steep cliffs."),
  L("halong", "Ha Long Bay", "island", 20.91, 107.18, 30, "Thousands of limestone towers rising from emerald water."),
  L("mekong", "The Mekong Delta", "river", 9.8, 105.8, 120, "Nine dragons of river meeting the sea."),
  L("sundarbans", "The Sundarbans", "forest", 21.95, 89.18, 120, "The largest mangrove forest, home of the Bengal tiger."),
  L("maldives", "The Maldives", "island", 3.2, 73.22, 300, "Ringed atolls scattered like pearls."),
  L("reef", "The Great Barrier Reef", "water", -18.29, 147.7, 600, "The largest living structure on Earth."),
  L("gibraltar", "Strait of Gibraltar", "water", 35.97, -5.6, 35, "Fourteen kilometres between Europe and Africa."),
  L("channel", "The English Channel", "water", 50.2, -1.0, 120, "The busy strait between England and France."),
  L("fjords", "Norwegian fjords", "water", 61.1, 6.8, 220, "Steep valleys flooded by the sea."),
  L("geneva", "Lake Geneva", "water", 46.45, 6.55, 40, "A crescent of blue at the foot of the Alps."),
  L("venice", "Venice Lagoon", "water", 45.43, 12.33, 20, "A floating city in a shallow lagoon.", true),
  L("bosphorus", "The Bosphorus", "water", 41.12, 29.06, 25, "The strait that splits Istanbul between two continents.", true),
  L("nyc", "New York City", "city", 40.7128, -74.006, 25, "Manhattan's grid, glittering at night.", true),
  L("vegas", "The Las Vegas Strip", "city", 36.1147, -115.1728, 15, "The brightest spot on Earth from orbit.", true),
  L("la", "Los Angeles", "city", 34.05, -118.24, 45, "An endless carpet of lights to the Pacific.", true),
  L("sf", "Golden Gate & the Bay", "city", 37.8199, -122.4783, 30, "A red bridge across the fog-filled strait.", true),
  L("chicago", "Chicago", "city", 41.88, -87.63, 30, "Skyscrapers on the shore of Lake Michigan.", true),
  L("mexico", "Mexico City", "city", 19.4326, -99.1332, 35, "A megacity in a high mountain basin.", true),
  L("rio", "Rio de Janeiro", "city", -22.9068, -43.1729, 25, "Sugarloaf, beaches and forested peaks.", true),
  L("london", "London", "city", 51.5074, -0.1278, 30, "The Thames winding through the capital.", true),
  L("paris", "Paris", "city", 48.8566, 2.3522, 20, "The City of Light, living up to its name.", true),
  L("rome", "Rome", "city", 41.9028, 12.4964, 15, "The Eternal City on its seven hills.", true),
  L("moscow", "Moscow", "city", 55.7558, 37.6173, 30, "Rings of light radiating from the Kremlin.", true),
  L("istanbul", "Istanbul", "city", 41.0082, 28.9784, 25, "Domes and minarets where Europe meets Asia.", true),
  L("cairo", "Cairo", "city", 30.0444, 31.2357, 25, "Africa's largest city on the banks of the Nile.", true),
  L("dubai", "Dubai", "city", 25.2048, 55.2708, 25, "Palm islands and the world's tallest tower.", true),
  L("mumbai", "Mumbai", "city", 19.076, 72.8777, 25, "A peninsula city humming with twenty million lives.", true),
  L("delhi", "Delhi", "city", 28.6139, 77.209, 30, "A sprawling capital, glowing orange at night.", true),
  L("bangkok", "Bangkok", "city", 13.7563, 100.5018, 25, "The Chao Phraya curving through the city of angels.", true),
  L("singapore", "Singapore", "city", 1.3521, 103.8198, 20, "A garden city ringed by waiting ships.", true),
  L("hongkong", "Hong Kong", "city", 22.3193, 114.1694, 20, "Towers crowded between mountains and harbour.", true),
  L("shanghai", "Shanghai", "city", 31.2304, 121.4737, 35, "A forest of towers on the Huangpu River.", true),
  L("beijing", "Beijing", "city", 39.9042, 116.4074, 30, "Ring roads around the Forbidden City.", true),
  L("seoul", "Seoul", "city", 37.5665, 126.978, 30, "Mountains and the Han River through a neon city.", true),
  L("tokyo", "Tokyo", "city", 35.6762, 139.6503, 40, "The largest metropolis on Earth, lit to the horizon.", true),
  L("sydney", "Sydney Harbour", "city", -33.8688, 151.2093, 30, "The Opera House and the Coathanger.", true),
];

export const LANDMARK_BY_ID: Record<string, Landmark> = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));
