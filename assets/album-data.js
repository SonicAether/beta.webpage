// Singing Air World Prayer: which place sounds when. Times run through the whole album.
// t: minute and second from which a place is heard · place: its name on the map · geo: latitude, longitude
// (rounded where the exact spot is nobody's business) · over: seconds the passage from the place before takes, if not 20.
// Only one place is lit at a time, two only during a passage. Sounds that run alongside are not mentioned here.
export const ALBUM = {
  title: "Singing Air World Prayer", by: "Daniel Aron de Jong",
  // shown: false keeps every mention of the album off the page; it opens only through its own address, fieldrec.html#album
  shown: false,
  length: "71:26",
  // the whole album; out: false keeps the link off the page until it can be heard there
  link: "https://aronstadler.bandcamp.com/album/singing-air-world-prayer", out: false,
  // cuts: true plays only one passage of each piece (cut: from, to, within the piece), softly faded at both ends
  cuts: true,
  parts: ["Singing Air", "World Prayer"],
  // start: exact running time in seconds · src: the passage as a file of its own, already faded (without one the lights run in silence)
  pieces: [
    { part: 0, cut: ["0:13", "4:13"], start: 0, end: 630.996, src: "https://res.cloudinary.com/dainslgf8/video/upload/v1798494196/singing-air-world-prayer-1_kvhlcb.mp3", name: "High-pitched swarms · Ferry Madalena and machine overtones · Stormy winds at the abandoned RDP radio tower · Singing Air at Greenore Point and the old Rosslare ferry terminal" },
    { part: 0, cut: ["3:10", "7:00"], start: 630.996, end: 1112.059, src: "https://res.cloudinary.com/dainslgf8/video/upload/v1798494197/singing-air-world-prayer-2_nhtoe2.mp3", name: "Nightly dike citizen · Ebb tide and mudflat crackle · Gathering at Furna do Frei Matias" },
    { part: 0, cut: ["3:38", "8:50"], start: 1112.059, end: 2184.443, src: "https://res.cloudinary.com/dainslgf8/video/upload/v1798494198/singing-air-world-prayer-3_nzoeak.mp3", name: "Purring moor · Wild geese · Soft rain · Monoculture Steinsetzung Hunt · Angry towers · Swimming lady sings a song at Vila Franca harbour" },
    { part: 1, cut: ["0:37", "4:07"], start: 2184.443, end: 2537.615, src: "https://res.cloudinary.com/dainslgf8/video/upload/v1798494199/singing-air-world-prayer-4_tlcafu.mp3", name: "Incoming flood tide at Jade Bay" },
    { part: 1, cut: ["4:00", "7:50"], start: 2537.615, end: 3098.048, src: "https://res.cloudinary.com/dainslgf8/video/upload/v1798494200/singing-air-world-prayer-5_mczto4.mp3", name: "Ancient stone cave drone · Dune grass velvet · Ocean at St. Helens · Arklow stone beach" },
    { part: 1, cut: ["0:00", "4:44"], start: 3098.048, end: 4285.582, src: "https://res.cloudinary.com/dainslgf8/video/upload/v1798494202/singing-air-world-prayer-6_muwadn.mp3", name: "Nightly creature · Approaching thunderstorm at northern pine forest · Svarte veien, Engerdal · Dawn chorus Holmevatten · Night of the billywitch · Choir of frogs" },
  ],
  places: [
    { t: "0:00", place: "Dangast", geo: [53.435, 8.14] },                       // the dike between Dangast and Varel
    { t: "1:33", place: "Madalena – Faial", geo: [38.535, -28.575] }, // the ferry, in the channel
    { t: "3:25", place: "RDP radio tower", geo: [37.76, -25.49] },              // São Miguel, at the crater in the middle of the island
    { t: "3:55", place: "Greenore Point", geo: [52.2412, -6.3161] },
    { t: "6:38", place: "Rosslare", geo: [52.252, -6.337] },                    // the old ferry terminal
    { t: "10:30", place: "Schillig", geo: [53.7, 8.02] },
    { t: "14:10", place: "Furna do Frei Matias", geo: [38.5, -28.45] },
    { t: "18:32", place: "Spolsener Moor", geo: [53.371, 7.874] },
    { t: "26:30", place: "Bohlenbergerfeld", geo: [53.41, 7.91] },
    { t: "28:10", place: "Steinsetzung Hunt", geo: [53.395, 7.84] },            // south-east of Hopelser Wald
    { t: "30:00", place: "Fuhrenkamp", geo: [53.395, 7.9] },                    // the wind turbines west of it
    { t: "33:45", place: "Vila Franca do Campo", geo: [37.7135, -25.4325] },
    { t: "36:24.5", place: "Mouth of the Jade", geo: [53.405, 8.235], over: 5 },
    { t: "42:10", place: "Pico", geo: [38.545, -28.44] },           // a cave in the north-west of the island
    { t: "44:00", place: "St. Helens", geo: [52.226, -6.322] },
    { t: "48:50", place: "Arklow", geo: [52.7817, -6.1457] },
    { t: "51:38", place: "Holmevatten", geo: [57.9968, 11.9803] },
    { t: "52:15", place: "Engerdal", geo: [61.8759, 11.8848] },
    { t: "61:45", place: "Bohlenbergerfeld", geo: [53.41, 7.91] },
    { t: "64:15", place: "Nordre Kornsjø", geo: [58.904, 11.643] },
    { t: "68:00", place: "Schwarzes Meer", geo: [53.41, 7.88] },
  ],
};
