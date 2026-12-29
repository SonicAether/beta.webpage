// Shrine catalogue. One entry per recording.
// area: recordings with the same area share one marker on the overview; from four on it carries only the
// name of the area, and the places appear below it as one comes closer.
// geo: [latitude, longitude] of the recording; places the shrine on the overview of Europe.
// near: how close the camera starts, 1 = as usual.
// view: compass heading (degrees) the camera looks toward when the scan opens (default 0 = north).
// labelLow: in the scan, its name stands a line lower (two crosses close together).
// spot: [u, v] position of the recording inside its scan, from the north-west corner (default: the centre).
// The ground around each shrine is assets/terrain/<id in lower case>.png (e.g. s-01.png), built from a LIDAR scan;
// source: where the scan comes from; a name in [brackets] becomes a link (SOURCES in shrines.js);
// terrain: another shrine's scan, shared (each recording then stands at its own spot in it).
// Fields marked "~" are estimated from the original blog text; coordinates are approximate.
// prayer: paragraphs of the prayer or poem (German; <br> for line breaks); prayerBy: its author, if any;
// prayerEn: an English version, as close to the German as possible.
// notes: optional field notes, paragraphs from the archive page (fieldrec-archive.html); photos: { id, w, h, alt, cap }
// with the picture's id on Cloudinary (delivered small and without its metadata), or src: its name in assets/photos (900 and 1800 px wide).
// way: optional, the way across a scan led by hand: [u, v] points and shrine ids, from edge to edge; between
// them it still finds its footpath over land (otherwise it is found over the ground from edge to edge).
// Order and numbers follow the pilgrim way, from the south-west (S-01, St. Helens) to the north-east
// (S-14, Skedbrosjön); the way itself is assets/route.json (tools/route.py).
const SRC_WX = "reconstruction, not a scan: heights [Copernicus DEM], fields and shore [Sentinel-2], outlines © [OpenStreetMap]";
export const SHRINES = [
  {
    id: "S-01",   // from the reels (Field Atlas); place approximate
    place: "St. Helens",   // its name on the map
    name: "Wind, dunes, ocean",
    region: "St. Helens Bay, Rosslare, County Wexford, IE",
    coords: "≈ 52.23° N, 6.32° W",
    date: "2025-11-20",
    time: "19:32",
    temp: "—",
    weather: "—",
    wind: "—",
    rig: "—",
    src: "assets/audio/wind-dunes-st-helens.mp3",
    area: "Wexford",
    geo: [52.2328, -6.3248],   // approximate, in the dunes above the beach
    // the real coast from Rosslare Harbour round Greenore Point to St. Helens, shared by S-01 to S-03. Not a scan:
    // rebuilt from open data (tools/coast_wexford.py), until a laser scan of this stretch can be had
    terrain: "wexford.png",
    relief: 0.36,
    walls: true,          // cliff faces drawn down to the sea
    spot: [0.6295, 0.6680],
    near: 0.74,
    km: 5,                // width of the scan, for the scale bar
    source: SRC_WX,
    photos: [{ src: "st-helens-dusk", w: 1800, h: 1350, alt: "A furry microphone windshield on a stand on the beach, a wave breaking behind the rocks in the last light", cap: "St. Helens, 20 November 2025" }],
    synth: { wind: 0.9, water: 0.6, birds: 0.0, tone: 260 },
    prayer: [],   // text to follow
  },
  {
    id: "S-02",   // until 11/2026: S-11
    place: "Ruin",   // its name on the map
    name: "Ruin, elder, storm",
    region: "Greenore Point, Rosslare, County Wexford, IE",
    coords: "52.2403° N, 6.3158° W · 16 m",
    date: "2025-11-20",
    time: "15:42",   // from the reel; sky as in the photograph
    temp: "—",
    weather: "clear",
    wind: "—",
    rig: "—",
    src: "https://res.cloudinary.com/dainslgf8/video/upload/v1795040792/SturmbenHolunderRuineGrenorePointSHORT_gmedck.mp3",
    area: "Wexford",
    geo: [52.240347883026, -6.3157573342323],   // exactly as in the file's tags (Greenore Watch House)
    terrain: "wexford.png",
    relief: 0.36,
    walls: true,
    labelLow: true,       // S-03 stands 90 m further north
    spot: [0.7492, 0.4976],
    near: 0.74,           // the camera starts closer than in other scans: half of this one is sea
    km: 5,
    source: SRC_WX,
    photos: [{ src: "greenore-ruin", w: 1800, h: 1350, alt: "A small roofless ruin on a meadow by the sea in low sun, an elder growing over its walls", cap: "Greenore Point, 20 November 2025" }],
    // draft text
    notes: [
      "Less than a hundred metres from the singing fence stands a small ruin, rough stone and concrete blocks, without a roof. The only one still living there is an elder. It has grown up inside the walls and looks out over them towards the sea.",
      "On this day the storm came across the headland in long gusts. In the lee of the wall I could just about stand upright. Notice how each gust announces itself: first it is far out over the meadow, then it runs into the bare branches of the elder, which hiss almost like rain, and only then does it lean against the walls. Beneath it all lies the distant surf, so even that after a while you no longer notice it.",
    ],
    synth: { wind: 0.9, water: 0.3, birds: 0.0, tone: 300 },
    prayer: [],   // text to follow
  },
  {
    id: "S-03",   // until 11/2026: S-09
    terrain: "wexford.png",
    place: "Greenore Point",   // its name on the map
    name: "Cliff coast, singing fence, distant surf",
    region: "Greenore Point, Rosslare, County Wexford, IE",
    coords: "52.2412° N, 6.3161° W · 12 m",
    date: "2025-11-20",
    time: "~ 15:10",   // the photograph with the microphone in place; sky as in the photograph
    temp: "—",
    weather: "clear",
    wind: "—",
    rig: "Nevaton MC59 omni · baffled AB · Sennheiser MKH 8018 · Zoom F6",
    src: "https://res.cloudinary.com/dainslgf8/video/upload/v1794834151/SingenderzaunGrenorePointIrlandSHORT_mdrrik.mp3",
    area: "Wexford",
    geo: [52.241157637124, -6.3161070557458],   // exactly as in the file's tags
    relief: 0.36,
    walls: true,          // cliff faces drawn down to the sea
    spot: [0.7440, 0.4797],   // where it was recorded, on the cliff
    // the way, led by hand: from the dunes (S-01) along the cliffs round the point, then past the harbour and north-west along
    // the bay to the edge; it begins in the dunes, the start of the whole way
    way: ["S-01", [0.637, 0.638], [0.651, 0.608], [0.701, 0.555], "S-02", "S-03", [0.655, 0.412], [0.53, 0.355], [0.47, 0.265], [0.375, 0.265], [0.286, 0.268], [0.17, 0.288], [0.072, 0.276], [0.03, 0.246], [0, 0.224]],
    near: 0.74,           // the camera starts closer than in other scans: half of this one is sea
    km: 5,                // width of the scan, for the scale bar
    source: SRC_WX,
    photos: [{ src: "greenore-fence", w: 1800, h: 1350, alt: "A furry microphone windshield between two wrecked cars, a tall steel fence behind them", cap: "Greenore Point, 20 November 2025" }],
    // draft text
    notes: [
      "I had actually come to Greenore Point for the surf. But before I could hear the sea, there was another sound: from somewhere up on the cliff came a choir, or perhaps a train that had lost its way between the harbour and the meadows.",
      "It took me a while to find the singers: a metal fence that guards someone's private land along the stormy cliff coast. A few wrecked cars also block the way. There seems to be some debate regarding the public hiking path around this remote corner.",
      "Every pale has its own pitch, and two of them are so close together that they slowly beat against each other. The stronger gusts bring in the high voices. When the wind lets go, the whole choir falls silent at once, and for a few seconds only the surf below the cliffs remains.",
      "The wind was far too strong to leave the microphones out in the open. But two of the wrecked cars stood nose to nose in front of the fence, as if they had met there to listen, and between them was the only calm spot on the whole headland. While I was waiting in the grass, an elderly man came by with his dog, stopped, listened for a moment and said: “In good voice today.” Then he walked on. I still don't know whether he meant the fence or the dog.",
    ],
    synth: { wind: 0.6, water: 0.7, birds: 0.1, tone: 520 },
    prayer: [
      "Müde<br>und einsam.<br>Müde,<br>bis der Verstand schmerzt.<br>Von den Klippen<br>rinnt Salzwasser.<br>Taub die Finger,<br>bebend die Knie.<br>Jetzt gilt es,<br>jetzt darfst du nicht loslassen.",
      "Andrer Weg<br>hat Rastplätze<br>in der Sonne<br>sich zu begegnen.<br>Aber dieser Weg<br>ist der deine,<br>und es gilt jetzt,<br>jetzt darfst du nicht versagen.",
      "Weine,<br>wenn du kannst,<br>weine,<br>doch klage nicht.<br>Dich wählte der Weg –<br>und du sollst danken.",
    ],
    prayerBy: "Dag Hammarskjöld",
    prayerEn: [
      "Tired<br>and lonely.<br>Tired,<br>until the mind aches.<br>Down the cliffs<br>runs salt water.<br>Numb the fingers,<br>trembling the knees.<br>Now is the time,<br>now you must not let go.",
      "Other ways<br>have resting places<br>in the sun<br>to meet one another.<br>But this way<br>is yours,<br>and now is the time,<br>now you must not fail.",
      "Weep<br>if you can,<br>weep,<br>but do not complain.<br>The way chose you –<br>and you shall give thanks.",
    ],
  },
  {
    id: "S-04",   // until 11/2026: S-06
    terrain: "s-03.png",   // the file keeps its first number
    place: "Arklow",   // its name on the map
    name: "Shingle beach, shallow waves",
    region: "South Beach, Arklow, County Wicklow, IE",
    coords: "52.7817° N, 6.1457° W",
    date: "2025-08-22",
    time: "17:20",
    temp: "8 °C",
    weather: "partly cloudy",
    wind: "2 Bft SW",   // weather filled in from the Open-Meteo archive (ERA5), the hour nearest the recording
    rig: "Nevaton MC59 omni · baffled AB · Zoom F3",
    src: "https://res.cloudinary.com/dainslgf8/video/upload/v1794834149/250822WellenschmatzenKiesstrandArklowIrlandSHORT_g0puec.mp3",
    area: "Arklow",
    geo: [52.7817, -6.1457],
    view: 270,            // the scan is first seen looking west, the coast at the bottom
    spot: [0.835, 0.555],   // estimated position of the beach inside the scan
    source: "LIDAR [GSI Ireland]",
    photos: [{ src: "arklow-bay", w: 1800, h: 1350, alt: "Old concrete silos by a calm bay under evening clouds, a gull above", cap: "22 August 2025" }],
    synth: { wind: 0.2, water: 1.0, birds: 0.05, tone: 240 },
    prayer: [
      "Gott, ohne dein Wort hat die Seele kein Ohr,<br>ohne dein Ohr hat die Seele kein Wort.",
    ],
    prayerBy: "Rumi",
    prayerEn: [
      "God, without your word the soul has no ear,<br>without your ear the soul has no word.",
    ],
  },
  {
    id: "S-05",   // until 11/2026: S-05
    terrain: "s-04.png",   // the file keeps its first number
    place: "Hopelser Wald", side: "left",   // its name on the map
    name: "Hopelser Wald",
    region: "East Frisia, Lower Saxony, DE",
    coords: "≈ 53.41° N, 7.81° E",
    date: "2025-03-29",
    time: "~18:00",
    temp: "11 °C",
    weather: "sunny",
    wind: "3–4 Bft W",
    rig: "Nevaton MC59 wide cardioid · NOS 35 cm · 90°",
    src: "assets/audio/hopelser-wald.mp3",   // 4:25–9:15 of the long recording: https://res.cloudinary.com/dainslgf8/video/upload/v1748211069/250329_002_Hopelser_Wald_lmbkap.mp3
    area: "East Frisia",
    geo: [53.410, 7.807],   // estimated: the eastern part of the forest, as the field notes say
    relief: 0.24,
    spot: [0.6625, 0.53],
    km: 4,                // width of the scan, for the scale bar (tools/scan_open.py)
    source: "LIDAR © GeoBasis-DE / [LGLN] (2021), CC BY 4.0",
    photos: [{ id: "v1748256938/IMG_3168_i8ipn3", w: 4032, h: 3024, alt: "Low sun falling onto a path through dark spruces", cap: "Hopelser Wald, November 2024" }],
    notes: [
      "This recording was actually intended more as a test for my new Nevaton MC 59 microphones with a wide cardioid pattern. Ultimately, it turned out to be a small stroke of luck.",
      "Towards early evening, I headed to the eastern part of the Hopelser Forest in East Frisia, so that with a westerly wind, I would be at least somewhat shielded from the traffic noise from the neighboring town of Wiesmoor. The forest was teeming with life; many bird species were energetically heralding the spring. Notice the airy rustling of the spruce canopy during the occasional stronger gusts of wind.",
      "At 6 PM sharp, another sound drifted through the trees: the church bells from Wiesmoor. They echoed for a long time, like a lingering chord, as the wind slowly subsided and the birds began their evening song. This combination created a meditative musicality that perhaps even the birds themselves seemed to enjoy. The bells must have rung for at least 10 minutes. The beat frequencies came in waves with the soft wind gusts, while the traffic noise almost completely disappeared. Wonderful!",
    ],
    synth: { wind: 0.7, water: 0.0, birds: 0.5, tone: 1200, bells: 0.6 },
    prayer: [
      "Gottes Lob wandert und Erde darf hören.<br>Einst sang Maria, sie jubelte Antwort.<br>Wir stehn im Echo der Botschaft vom Leben:",
      "Den Herrn preist meine Seele.<br>Ich freue mich, dass er mein Retter ist.<br>Der Hohe schaut die Niedrige an.<br>Halleluja.",
    ],
    prayerBy: "Svein Ellingsen / Jürgen Henkys",
    prayerEn: [
      "God’s praise is wandering, and the earth may hear.<br>Once Mary sang, rejoicing in answer.<br>We stand in the echo of the message of life:",
      "My soul praises the Lord.<br>I rejoice that he is my saviour.<br>The Most High looks upon the lowly.<br>Hallelujah.",
    ],
  },
  {
    id: "S-06",   // until 11/2026: S-02
    terrain: "s-05.png",   // the file keeps its first number
    place: "Spolsener Moor", side: "left",   // its name on the map
    name: "Purring moor, pine, birch",
    region: "Spolsener Moor, Uplengen, Lower Saxony, DE",
    coords: "53.3713° N, 7.8738° E · 12 m",
    date: "2026-04-15",
    time: "10:49",
    temp: "15 °C",
    weather: "mainly clear",
    wind: "3 Bft S",   // weather filled in from the Open-Meteo archive (ERA5), the hour nearest the recording
    rig: "—",
    src: "assets/audio/purring-moor-spolsener-moor.mp3",   // 3:36–7:50 of the long recording: https://res.cloudinary.com/dainslgf8/video/upload/v1794834154/260412005SpolsenerMooramSumpfMoorknisterncutEq24bit_slmnah.mp3
    area: "East Frisia",
    geo: [53.37127037, 7.87380695],   // exactly as in the file's tags
    relief: 0.16,
    spot: [0.5974, 0.4523],
    km: 4,                // width of the scan; the round lake is the Lengener Meer, south of it the peat cuttings
    source: "LIDAR © GeoBasis-DE / [LGLN] (2021), CC BY 4.0 · [OpenStreetMap]",
    photos: [{ src: "moor-night", w: 1800, h: 2400, alt: "Two furry microphones by a birch at night, lit by a torch", cap: "Spolsener Moor, 15 April 2026" }],
    synth: { wind: 0.3, water: 0.3, birds: 0.5, tone: 700 },
    prayer: [
      "Jesus, liebster Herr Jesus!<br>Ich bitt, dass du mich annimmst<br>zum Docht auf der Lampen,<br>zu der du das Öl gibst.",
      "Geht mir nit darum,<br>ob mein Leib verdorrt wie Gras,<br>aber um dein Bild in mir geht es.<br>Zünd dein Licht an und lass mich sein<br>wie ein heiliges Feuer am Rande der finstern Öde,<br>damit die im Dunkeln wissen, wo du zu finden bist.<br>Aus dir kommt, was gut in mir ist,<br>aus mir das Schwache und Geringe.<br>Erbarm dich meiner, Herr!",
    ],
    prayerBy: "Matthias Nithart (Grünewald)",
    prayerEn: [
      "Jesus, dearest Lord Jesus!<br>I pray that you will take me<br>as the wick in the lamp<br>to which you give the oil.",
      "It matters not to me<br>whether my body withers like grass,<br>but your image in me, that is what matters.<br>Kindle your light and let me be<br>like a holy fire at the edge of the dark wasteland,<br>so that those in the darkness know where you are to be found.<br>From you comes what is good in me,<br>from me the weak and the lowly.<br>Have mercy on me, Lord!",
    ],
  },
  {
    id: "S-07",   // from the reels (Field Atlas), December 2026; place approximate
    place: "Spolsener Moor, cranes",   // its name on the map
    site: "Spolsener Moor",   // so close to that shrine that both share one cross, also from close by
    name: "Forest edge, moor, cranes",
    region: "Spolsener Moor, Uplengen, Lower Saxony, DE",
    coords: "≈ 53.38° N, 7.87° E",
    date: "2026-04-12",
    time: "20:53",
    temp: "7 °C",
    weather: "—",
    wind: "—",
    rig: "—",
    src: "assets/audio/cranes-spolsener-moor.mp3",
    area: "East Frisia",
    geo: [53.3754, 7.8707],   // approximate
    // shares the scan of the purring moor
    terrain: "s-05.png",
    relief: 0.16,
    spot: [0.545, 0.335],
    km: 4,
    source: "LIDAR © GeoBasis-DE / [LGLN] (2021), CC BY 4.0 · [OpenStreetMap]",
    synth: { wind: 0.2, water: 0.1, birds: 0.6, tone: 600 },
    prayer: [],   // text to follow
  },
  {
    id: "S-08",   // until 12/2026: S-06
    terrain: "s-06.png",   // the file keeps its first number
    place: "Bohlenbergerfeld",   // its name on the map
    name: "The night of the Billy Witch",
    region: "Bohlenbergerfeld, Lower Saxony, DE",
    coords: "≈ 53.41° N, 7.91° E",
    date: "2025-05-18",
    time: "~21:45",
    temp: "10 °C",
    weather: "clear",
    wind: "calm",
    rig: "Nevaton MC59 omni · baffled AB 35 cm · 90°",
    src: "assets/audio/billy-witch-bohlenbergerfeld.mp3",   // 0:40–4:50 of the long recording: https://res.cloudinary.com/dainslgf8/video/upload/v1748357450/250518_001_Maik%C3%A4fer_Abend_Reh_am_Teich_bearbeitet_wrnred.mp3
    area: "East Frisia",
    geo: [53.4126, 7.9091],   // the village; on purpose not the exact place
    relief: 0.28,
    spot: [0.5, 0.5],
    km: 4,
    source: "LIDAR © GeoBasis-DE / [LGLN] (2021), CC BY 4.0 · [OpenStreetMap]",
    photos: [{ id: "v1748358154/IMG_2765_jjmpj5", w: 3024, h: 4032, alt: "A band of cloud in the last light above dark trees", cap: "Late evening, August 2024" }],
    notes: [
      "The late evening of this day in 2025 will mark the peak of the maybug (cockchafer) flight in northern Germany. The sheer number of maybugs was already immense in 2024, and seems to be at a similarly high level this year too.",
      "The late evening was particularly striking for about a good hour. I noticed this loud buzzing and droning by chance when I let the cats out of the house. Maybugs were everywhere! There must have been thousands on the property alone. The crowns of the oak trees were teeming; there was scratching and buzzing everywhere. While setting up the microphones right on the bank of the pond, under the oak trees and a large beech, two maybugs already collided with me.",
      "In the first five minutes or so of the recording, a rather mysterious incident occurred: First, you can hear the tomcat lapping water at the pond, and shortly thereafter, two sounds that cats make during fights or when annoyed. A moment later, something rustles on the embankment, followed by loud footsteps in the gravel where the microphone stand was also positioned. Unfortunately, I can't say for sure what it was, as I was comfortably sitting in front of the TV at the time. Probably a deer, perhaps a Sasquatch.",
    ],
    synth: { wind: 0.1, water: 0.2, birds: 0.1, tone: 140, drone: 0.7 },
    prayer: [],   // text to follow
  },
  {
    id: "S-09",   // from the reels (Field Atlas), December 2026; place approximate
    place: "Petershörn",   // its name on the map
    name: "Dike, grazing sheep",
    region: "Petershörn, Jadebusen, Lower Saxony, DE",
    coords: "≈ 53.45° N, 8.07° E",
    date: "—",
    time: "16:45",
    temp: "8 °C",
    weather: "—",
    wind: "—",
    rig: "—",
    src: "assets/audio/sheep-petershoern.mp3",
    area: "East Frisia",
    geo: [53.45, 8.07],   // approximate
    scan: false,          // its own scan is still to be made (tools/scan_open.py)
    source: "",
    photos: [{ src: "sheep-microphones", w: 1800, h: 1350, alt: "Two furry microphones side by side in front of a meadow with grazing sheep", cap: "17 April 2025" }],
    synth: { wind: 0.4, water: 0.1, birds: 0.3, tone: 420 },
    prayer: [],   // text to follow
  },
  {
    id: "S-10",   // until 12/2026: S-07
    terrain: "s-07.png",   // the file keeps its first number
    place: "Vareler Schleuse",   // its name on the map
    name: "Incoming flood tide",
    region: "Vareler Schleuse, Jadebusen, Lower Saxony, DE",
    coords: "53.4104° N, 8.1962° E · 1 m",
    date: "2026-07-24",
    time: "21:00",
    temp: "17 °C",
    weather: "overcast",
    wind: "2 Bft SW",   // weather filled in from the Open-Meteo archive (ERA5), the hour nearest the recording
    rig: "—",
    src: "https://res.cloudinary.com/dainslgf8/video/upload/v1794834152/260724003VarelerSchleuseUferbschungWellenschmatzenFlutFellAPE40EQedit_dntubs.mp3",
    area: "East Frisia",
    geo: [53.410385342996, 8.1961923837662],   // exactly as in the file's tags
    // dike, polder, salt marsh and upper Watt from the laser scan of the state survey, the outer Watt with its
    // Priele from the 1 m survey of the Jade (EMODnet Bathymetry); the tide stands just above sea level (tools/scan_open.py)
    relief: 0.2,
    spot: [0.2927, 0.5488],   // on the bank at the sluice, where the Jade and the harbour channel meet
    km: 4.6,              // width of the scan, for the scale bar
    // in along the harbour to the sluice, out to the shrine, and away south on the crown of the dike
    way: [[0.01, 0.545], [0.09, 0.545], [0.165, 0.548], "S-10", [0.185, 0.575], [0.201, 0.6], [0.208, 0.63], [0.214, 0.66], [0.221, 0.69], [0.229, 0.72], [0.242, 0.75], [0.256, 0.78], [0.271, 0.81], [0.292, 0.84], [0.314, 0.87], [0.336, 0.9], [0.358, 0.93], [0.382, 0.96], [0.406, 0.99]],
    source: "LIDAR © GeoBasis-DE / [LGLN] (2020), CC BY 4.0 · Watt survey [EMODnet Bathymetry], CC BY 4.0",
    synth: { wind: 0.4, water: 0.8, birds: 0.4, tone: 380 },
    prayer: [
      "Nimm mich, lieber Gott. Dir will ich ganz gehören. Alle meine Pläne lege ich dir zu Füßen.",
      "Gebrauche mich heute in deinem Dienst. Bleib an meiner Seite und lass alles, was ich tue und sage, aus deiner Kraft heraus und in deinem Sinn geschehen. Amen.",
    ],
    prayerEn: [
      "Take me, dear God. I want to belong to you wholly. All my plans I lay at your feet.",
      "Use me today in your service. Stay at my side, and let all that I do and say come about out of your strength and in your spirit. Amen.",
    ],
  },
  {
    id: "S-11",   // from the reels (Field Atlas), December 2026; place approximate
    place: "Bohusleden",   // its name on the map
    name: "Nordic spruce forest, rustling",
    region: "Bohusleden, Bohuslän, SE",
    coords: "≈ 57.99° N, 11.99° E",
    date: "—",
    time: "11:31",
    temp: "11 °C",
    weather: "—",
    wind: "—",
    rig: "—",
    src: "assets/audio/spruce-forest-bohusleden.mp3",
    area: "Bohuslän",
    geo: [57.9926, 11.9897],   // approximate
    // shares the scan of Holmevatten
    terrain: "s-08.png",
    relief: 0.9,
    water: "still",
    spot: [0.62, 0.72],
    km: 4.5,
    source: "LIDAR [Lantmäteriet] · placed by the outline of Holmevatten, [OpenStreetMap]",
    photos: [{ src: "bohusleden-spruce", w: 1800, h: 2400, alt: "A microphone on a mossy slope under tall spruces", cap: "Bohusleden, 4 May 2026" }],
    synth: { wind: 0.8, water: 0.0, birds: 0.2, tone: 500 },
    prayer: [],   // text to follow
  },
  {
    id: "S-12",   // until 12/2026: S-08
    terrain: "s-08.png",   // the file keeps its first number
    place: "Holmevatten",   // its name on the map
    name: "Lonely lake, gurgling water",
    region: "Holmevatten, Bohusleden, Stenungsund, SE",
    coords: "57.9968° N, 11.9803° E · 107 m",
    date: "2026-05-07",
    time: "14:23",
    temp: "14 °C",
    weather: "clear",
    wind: "2 Bft W",   // weather filled in from the Open-Meteo archive (ERA5), the hour nearest the recording
    rig: "—",
    src: "https://res.cloudinary.com/dainslgf8/video/upload/v1794834151/WellengluckernSeeuferniceStereoBohusledenSHORT_zr26u0.mp3",
    area: "Bohuslän",
    geo: [57.99685, 11.98025],
    // the scan was located by fitting the outline of Holmevatten (OpenStreetMap) onto it: 1.8 m per pixel
    relief: 0.9,
    water: "still",
    spot: [0.4966, 0.5383],   // the southern inlet by the shelter (vindskydd)
    km: 4.5,              // width of the scan, for the scale bar
    source: "LIDAR [Lantmäteriet] · placed by the outline of Holmevatten, [OpenStreetMap]",
    photos: [{ src: "holmevatten-evening", w: 1800, h: 1350, alt: "A small fire by the lake at dusk, a microphone on the shore", cap: "Holmevatten, 7 May 2026" }],
    synth: { wind: 0.2, water: 0.8, birds: 0.3, tone: 260 },
    prayer: [],   // text to follow
  },
  {
    id: "S-13",   // until 12/2026: S-09
    terrain: "s-09.png",   // the file keeps its first number
    place: "Engerdal", side: "left",   // its name on the map
    name: "Northern forest, creek, soft rain",
    region: "Engerdal, Innlandet, NO",
    coords: "61.8759° N, 11.8848° E · 792 m",
    date: "2026-08-26",
    time: "15:31",
    temp: "19 °C",
    weather: "soft rain",
    wind: "2 Bft SW",   // weather filled in from the Open-Meteo archive (ERA5), the hour nearest the recording
    rig: "—",
    src: "https://res.cloudinary.com/dainslgf8/video/upload/v1794834154/260826004BeautifulNorthernForestwithCreekandRain_oz1rbt.mp3",
    area: "Engerdal",
    geo: [61.8759, 11.8848],
    // the scan: Norway's laser terrain model around the recorded place, 6 m a pixel; lakes and streams from the
    // Norwegian water directorate, whose map has a small stream 6 m from these coordinates (tools/scan_open.py)
    relief: 1.3,
    water: "still",       // the lakes sparkle rather than drift
    streams: true,        // the fine streams drawn dense and bright
    spot: [0.3502, 0.6442],   // the recorded coordinates
    km: 8.4,              // width of the scan, for the scale bar
    // up along the eastern foot of the fell, to the stream, then north-east between the lakes
    way: [[0.500, 0.994], [0.506, 0.959], [0.511, 0.914], [0.509, 0.878], [0.504, 0.843], [0.496, 0.810], [0.486, 0.779], [0.471, 0.749], [0.454, 0.721], [0.432, 0.697], [0.407, 0.675], [0.373, 0.659], "S-13", [0.365, 0.625], [0.393, 0.604], [0.419, 0.580], [0.446, 0.554], [0.473, 0.524], [0.496, 0.493], [0.515, 0.461], [0.527, 0.429], [0.530, 0.396], [0.527, 0.364], [0.521, 0.335], [0.516, 0.307], [0.516, 0.279], [0.520, 0.250], [0.529, 0.221], [0.543, 0.193], [0.561, 0.165], [0.582, 0.139], [0.605, 0.115], [0.629, 0.096], [0.654, 0.089], [0.679, 0.087], [0.718, 0.095], [0.757, 0.099], [0.800, 0.087], [0.839, 0.057], [0.856, 0.030], [0.868, 0.007]],
    source: "LIDAR © [Kartverket], CC BY 4.0 · lakes and streams [NVE]",
    synth: { wind: 0.3, water: 0.8, birds: 0.2, tone: 320 },
    prayer: [
      "Lebe du in mir, heiliger Gott.<br>Ich möchte nichts als dasein<br>und durch dich leben.<br>Ich will mich lassen, mich freigeben.<br>Ich möchte mich öffnen<br>und mich geöffnet in der Hand halten,<br>dir entgegen.",
      "Wirke du in mir so,<br>dass du mein Leben bist.<br>Sei du um mich so,<br>dass du meine Welt bist.<br>Durchdringe mich,<br>dass ich selbst unwichtig werde<br>und du allein bleibst.",
    ],
    prayerBy: "Jörg Zink",
    prayerEn: [
      "Live in me, holy God.<br>I want nothing but to be here<br>and to live through you.<br>I want to let go of myself, to set myself free.<br>I want to open myself<br>and, opened, hold myself in my hand,<br>held out toward you.",
      "Work in me so<br>that you are my life.<br>Be around me so<br>that you are my world.<br>Pervade me,<br>so that I myself become unimportant<br>and you alone remain.",
    ],
  },
  {
    id: "S-14",   // until 12/2026: S-10
    terrain: "s-10.png",   // the file keeps its first number
    place: "Skedbrosjön",   // its name on the map
    name: "Skedbrosjön",
    region: "Rogen Nature Reserve, Härjedalen, SE",
    coords: "≈ 62.39° N, 12.29° E",
    date: "2025-08-01",
    time: "22:00",
    temp: "15 °C",
    weather: "clear",
    wind: "calm",
    rig: "Nevaton MC59 omni · AB 55 cm · 90°",
    src: "assets/audio/skedbrosjoen.mp3",   // 2:45–7:30 of the long recording: https://res.cloudinary.com/dainslgf8/video/upload/v1757937528/250801_002_Skedbrosj%C3%B6n_edit_o9juns.mp3
    area: "Härjedalen",
    geo: [62.3887, 12.2900],   // the south-eastern shore: in the photograph Skedbrofjället stands across the water, north-west
    relief: 1.3,
    water: "still",
    view: 300,            // the scan opens looking the way the photograph does
    spot: [0.6, 0.565],
    km: 5,                // width of the scan (tools/scan_open.py)
    source: "satellite survey [ArcticDEM], Polar Geospatial Center, CC BY 4.0 · [OpenStreetMap]",
    photos: [{ id: "v1757933883/IMG_4023_q9szaf", w: 4032, h: 3024, alt: "Two microphones on a stand by the lake, a dark mountain and a red evening sky behind", cap: "Skedbrosjön and Skedbrofjället, 1 August 2025, 22:16" }],
    notes: [
      "The borderland around Femundsmarka National Park in Norway and the Rogen Nature Reserve in Sweden is one of the loneliest, and to me, most beautiful regions in all of Europe. Having already wandered twice through this vast wilderness (without microphones), I was finally able to capture the pristine soundscapes that had so deeply enchanted me. The feeling of absolute stillness in the fjäll, the whisper of gnarled pines in the wind, or the distant murmur of a cold stream.",
      "At the moment of this recording, it is around 10 p.m. The air is completely still at Skedbrosjön, where tiny waves gently lap against the stones of the shore. The sun is just sinking behind the ridge of Skedbrofjället, staining the sky a luminous red. From the far end of the lake drifts the presence of a stream, its inflow shaping the soundscape. With the slightest movements of air across the water, the timbre of its murmur shifts from time to time. Now and then, a fish leaps — perhaps an Arctic grayling, perhaps a pike?",
    ],
    synth: { wind: 0.15, water: 0.9, birds: 0.05, tone: 180 },
    prayer: [
      "Gott, lass schweigen, was du nicht selbst in mir redest,<br>lass still stehen, was du nicht selbst bewegst,<br>nimm die Stelle ganz ein, die jetzt ich bin,<br>und tue in mir und durch mich, was dir gefällt.",
      "Lass dieses Ich untergehen<br>und sei du allein alles in allem.<br>Führe so mich ganz aus mir selbst,<br>und aus dem Meinen heraus in dich,<br>o mein Gott, mein Ursprung und mein Ende.",
    ],
    prayerBy: "nach Gerhard Tersteegen",
    prayerEn: [
      "God, let fall silent what you yourself do not speak in me,<br>let stand still what you yourself do not move,<br>take wholly the place that I now am,<br>and do in me and through me what pleases you.",
      "Let this self go under<br>and be you alone all in all.<br>So lead me wholly out of myself,<br>and out of what is mine into you,<br>O my God, my origin and my end.",
    ],
  },
];
