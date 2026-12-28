// The tracks of Quinta (quinta.html), lettered into the land like the names on a map.
// line: the course of the name, [u, v] points from the north-west corner (0..1); several lines: another one on each visit.
// kind: water (italic) · height (capitals, spaced) · land (capitals, widely spaced) · small (a lake, a rock)
// size: height of the letters at a window 1440 px wide. fill: how much of the line the name takes (0..1).
// audio: address of a sound file (e.g. on Cloudinary). With it a click on the name plays the track;
//        without it the line at the foot of the page leads to Bandcamp and Spotify.
export const ALBUMS = { rivers: "Rivers of Frequency, 2021", fragile: "Fragile Synchronicity, 2020" };
const bc = (slug) => "https://aronstadler.bandcamp.com/track/" + slug;
export const TRACKS = [
  { album: "rivers", title: "Rivers of Frequency", dur: "18:55", kind: "water", size: 25, fill: 1, line: [[.115, .145], [.200, .200], [.300, .248], [.390, .272], [.450, .295], [.485, .335]], spotify: "41QmvOBLrjVWXSHeEb2YhH", bandcamp: bc("rivers-of-frequency") },
  { album: "rivers", title: "Maritime", dur: "6:32", kind: "water", size: 30, fill: 1, line: [[.245, .646], [.330, .645], [.410, .658], [.495, .690]], spotify: "6Kb9zRmdOaFk3O03Eix017", bandcamp: bc("maritime") },
  { album: "rivers", title: "Schöpfung", dur: "20:20", kind: "height", size: 21, fill: 1, line: [[.170, .105], [.300, .155], [.420, .188], [.530, .228]], spotify: "2XsDd1PidDo0rywSVUhS22", bandcamp: bc("sch-pfung") },
  { album: "fragile", title: "Waypoint Error", dur: "4:32", kind: "small", size: 15, fill: 0, line: [[[.835, .285], [.960, .275]], [[.080, .475], [.210, .490]], [[.290, .900], [.420, .885]]], spotify: "4wQuCmRnpUxLOzDydeovIk", bandcamp: bc("waypoint-error") },
  { album: "fragile", title: "Healing Fountain", dur: "4:50", kind: "small", size: 15, fill: 0, line: [[.290, .540], [.440, .536]], spotify: "1SgVrW0woLj0S9fbMOiLlM", bandcamp: bc("healing-fountain-2") },
  { album: "fragile", title: "Fragile Synchronicity", dur: "4:55", kind: "water", size: 17, fill: 1, line: [[.729, .660], [.777, .712], [.829, .750], [.882, .770], [.935, .787]], spotify: "3YADZ3gSEkJDO0OIQcQTlT", bandcamp: bc("fragile-synchronicity") },
  { album: "fragile", title: "You and Me", dur: "2:41", kind: "water", size: 15, fill: 1, line: [[.696, .690], [.684, .727], [.674, .765], [.675, .800], [.679, .835]], spotify: "5YyNVaa859GNG4Di3Gqos1", bandcamp: bc("you-and-me") },
  { album: "fragile", title: "Mother", dur: "4:57", kind: "land", size: 25, fill: 1, line: [[.130, .755], [.220, .730], [.330, .750], [.420, .785]], spotify: "6rAQz25qdmicPyTaKMdwnF", bandcamp: bc("mother") },
  { album: "fragile", title: "For Dear Life", dur: "7:21", kind: "height", size: 14, fill: 1, line: [[.775, .165], [.815, .215], [.870, .245], [.945, .250]], spotify: "6ReQ1qpMkp0Evb72VKjHbu", bandcamp: bc("for-dear-life") },
  { album: "fragile", title: "Mintra", dur: "4:54", kind: "small", size: 14, fill: 0, line: [[.621, .868], [.657, .868]], spotify: "2cvKO2Axp4nuR2qT5LvrjI", bandcamp: bc("mintra") },
  { album: "fragile", title: "Great Spirit", dur: "3:37", kind: "height", size: 21, fill: 1, line: [[.590, .545], [.680, .555], [.770, .540], [.860, .555]], spotify: "3e83kGatS5zEG3wh4PvcSl", bandcamp: bc("great-spirit-2") },
  { album: "fragile", title: "Earth God", dur: "12:27", kind: "height", size: 17, fill: 0, line: [[.850, .420], [.985, .420]], spotify: "0Y5FnmjMrnbpz75laurcBf", bandcamp: bc("earth-god") },
  { album: "fragile", title: "Seelengrund", dur: "3:24", kind: "small", size: 15, fill: 0, line: [[.635, .425], [.690, .413], [.760, .400]], spotify: "66H4PSCVeMbvbwlSyZlnXT", bandcamp: bc("seelengrund") },
];
