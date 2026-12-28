// The tracks of Quinta (quinta.html). One entry per string, in the order of each release.
// at: [u, v] place on the land, from the north-west corner (0..1). To move a string, open quinta.html?place,
//     drag it, and copy the lines shown there into this file.
// at as a list of places: the string stands at another of them on every visit (Waypoint Error).
// spotify: track id. bandcamp: page of the track.
// rise: optional, how steeply the camera looks down on the place (default 0.27).
// audio: optional address of a sound file of your own (e.g. on Cloudinary). With it the page plays that file itself
//     and the ground moves with its real spectrum; without it the Spotify player is used, which no page can listen in on.
export const ALBUMS = [
  { id: "rivers", title: "Rivers of Frequency", meta: "Midira · MD-125", year: 2021 },
  { id: "fragile", title: "Fragile Synchronicity", meta: "Release I", year: 2020 },
];
const bc = (slug) => "https://aronstadler.bandcamp.com/track/" + slug;
export const TRACKS = [
  { album: "rivers", n: 1, title: "Rivers of Frequency", dur: "18:55", at: [0.300, 0.335], place: "on the braided bed of the river", rise: 0.42, spotify: "41QmvOBLrjVWXSHeEb2YhH", bandcamp: bc("rivers-of-frequency") },
  { album: "rivers", n: 2, title: "Maritime", dur: "6:32", at: [0.440, 0.655], place: "in the open water before the coast", spotify: "6Kb9zRmdOaFk3O03Eix017", bandcamp: bc("maritime") },
  { album: "rivers", n: 3, title: "Schöpfung", dur: "20:20", at: [0.165, 0.172], place: "where the river comes out of the mountains", spotify: "2XsDd1PidDo0rywSVUhS22", bandcamp: bc("sch-pfung") },
  { album: "fragile", n: 1, title: "Waypoint Error", dur: "4:32", at: [[0.880, 0.130], [0.130, 0.860], [0.862, 0.660], [0.330, 0.880]], place: "not where it was last time", spotify: "4wQuCmRnpUxLOzDydeovIk", bandcamp: bc("waypoint-error") },
  { album: "fragile", n: 2, title: "Healing Fountain", dur: "4:50", at: [0.272, 0.545], place: "in the small lake", rise: 0.5, spotify: "1SgVrW0woLj0S9fbMOiLlM", bandcamp: bc("healing-fountain-2") },
  { album: "fragile", n: 3, title: "Fragile Synchronicity", dur: "4:55", at: [0.690, 0.655], place: "where three channels meet", rise: 0.45, spotify: "3YADZ3gSEkJDO0OIQcQTlT", bandcamp: bc("fragile-synchronicity") },
  { album: "fragile", n: 4, title: "You and Me", dur: "2:41", at: [0.657, 0.765], place: "in the strait between two islands", rise: 0.42, spotify: "5YyNVaa859GNG4Di3Gqos1", bandcamp: bc("you-and-me") },
  { album: "fragile", n: 5, title: "Mother", dur: "4:57", at: [0.225, 0.700], place: "on the broad island", spotify: "6rAQz25qdmicPyTaKMdwnF", bandcamp: bc("mother") },
  { album: "fragile", n: 6, title: "For Dear Life", dur: "7:21", at: [0.788, 0.165], place: "at the edge of the cliff", spotify: "6ReQ1qpMkp0Evb72VKjHbu", bandcamp: bc("for-dear-life") },
  { album: "fragile", n: 7, title: "Mintra", dur: "4:54", at: [0.645, 0.865], place: "on a rock among the islands", spotify: "2cvKO2Axp4nuR2qT5LvrjI", bandcamp: bc("mintra") },
  { album: "fragile", n: 8, title: "Great Spirit", dur: "3:37", at: [0.677, 0.523], place: "on the highest summit", spotify: "3e83kGatS5zEG3wh4PvcSl", bandcamp: bc("great-spirit-2") },
  { album: "fragile", n: 9, title: "Earth God", dur: "12:27", at: [0.815, 0.437], place: "inside the collapsed summit", rise: 1, spotify: "0Y5FnmjMrnbpz75laurcBf", bandcamp: bc("earth-god") },
  { album: "fragile", n: 10, title: "Seelengrund", dur: "3:24", at: [0.700, 0.420], place: "in the valley no light of the scan has reached", rise: 0.66, spotify: "66H4PSCVeMbvbwlSyZlnXT", bandcamp: bc("seelengrund") },
];
