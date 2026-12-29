// The tracks of Aron Stadler (aronstadler.html), lettered into the land like the names on a map.
// line: the course of the name, [u, v] points from the north-west corner (0..1); several lines: another one on each visit.
// kind: where the name lies, on water or land
// audio: address of a sound file. With it a click on the name plays the track and then the album from there on, in the
//        order of this list; without it the line at the foot of the page leads to Bandcamp and Spotify.
// spotify: left out where a track is not there.
// cover: a square picture in assets/covers.
export const ALBUMS = {
  rivers: { title: "Rivers of Frequency", year: 2021, cover: "rivers.jpg", note: "Midira Records, MD-125", bandcamp: "https://aronstadler.bandcamp.com/album/rivers-of-frequency", spotify: "33BaFUigOl5aj3vRZ90Uay" },
  fragile: { title: "Fragile Synchronicity", year: 2020, cover: "fragile.jpg", note: "", bandcamp: "https://aronstadler.bandcamp.com/album/fragile-synchronicity", spotify: "67d5gSXrGgFAW34aUZBuwM" },
};
const bc = (slug) => "https://aronstadler.bandcamp.com/track/" + slug;
const mp3 = (name) => `assets/audio/aron-stadler/${name}.mp3`;       // 320 kb/s, from the masters
export const TRACKS = [
  { album: "rivers", title: "Rivers of Frequency", dur: "18:55", kind: "water", line: [[.115, .145], [.200, .200], [.300, .248], [.390, .272], [.450, .295], [.485, .335]], spotify: "41QmvOBLrjVWXSHeEb2YhH", bandcamp: bc("rivers-of-frequency"), audio: mp3("rivers-of-frequency") },
  { album: "rivers", title: "Maritime", dur: "6:32", kind: "water", line: [[.245, .646], [.330, .645], [.410, .658], [.495, .690]], spotify: "6Kb9zRmdOaFk3O03Eix017", bandcamp: bc("maritime"), audio: mp3("maritime") },
  { album: "rivers", title: "Schöpfung", dur: "20:20", kind: "land", line: [[.170, .105], [.300, .155], [.420, .188], [.530, .228]], spotify: "2XsDd1PidDo0rywSVUhS22", bandcamp: bc("sch-pfung"), audio: mp3("schoepfung") },
  { album: "fragile", title: "Love Reminds", dur: "3:28", kind: "land", line: [[.560, .125], [.690, .130]], bandcamp: bc("love-reminds-2"), audio: mp3("love-reminds") },
  { album: "fragile", title: "Waypoint Error", dur: "4:32", kind: "land", line: [[[.835, .285], [.960, .275]], [[.080, .475], [.210, .490]], [[.385, .478], [.520, .462]]], spotify: "4wQuCmRnpUxLOzDydeovIk", bandcamp: bc("waypoint-error"), audio: mp3("waypoint-error") },
  { album: "fragile", title: "Healing Fountain", dur: "4:50", kind: "land", line: [[.290, .540], [.440, .536]], spotify: "1SgVrW0woLj0S9fbMOiLlM", bandcamp: bc("healing-fountain-2"), audio: mp3("healing-fountain") },
  { album: "fragile", title: "Fragile Synchronicity", dur: "4:55", kind: "water", line: [[.729, .660], [.777, .712], [.829, .750], [.882, .770], [.935, .787]], spotify: "3YADZ3gSEkJDO0OIQcQTlT", bandcamp: bc("fragile-synchronicity"), audio: mp3("fragile-synchronicity") },
  { album: "fragile", title: "You and Me", dur: "2:41", kind: "water", line: [[.696, .690], [.684, .727], [.674, .765], [.675, .800], [.679, .835]], spotify: "5YyNVaa859GNG4Di3Gqos1", bandcamp: bc("you-and-me"), audio: mp3("you-and-me") },
  { album: "fragile", title: "A Place on Earth", dur: "6:33", kind: "land", line: [[.700, .850], [.830, .850]], bandcamp: bc("a-place-on-earth"), audio: mp3("a-place-on-earth") },
  { album: "fragile", title: "Mother", dur: "4:57", kind: "land", line: [[.130, .755], [.220, .730], [.330, .750], [.420, .785]], spotify: "6rAQz25qdmicPyTaKMdwnF", bandcamp: bc("mother"), audio: mp3("mother") },
  { album: "fragile", title: "For Dear Life", dur: "7:21", kind: "land", line: [[.775, .165], [.815, .215], [.870, .245], [.945, .250]], spotify: "6ReQ1qpMkp0Evb72VKjHbu", bandcamp: bc("for-dear-life"), audio: mp3("for-dear-life") },
  { album: "fragile", title: "Mintra", dur: "4:54", kind: "land", line: [[.621, .868], [.657, .868]], spotify: "2cvKO2Axp4nuR2qT5LvrjI", bandcamp: bc("mintra"), audio: mp3("mintra") },
  { album: "fragile", title: "Great Spirit", dur: "3:37", kind: "land", line: [[.590, .545], [.680, .555], [.770, .540], [.860, .555]], spotify: "3e83kGatS5zEG3wh4PvcSl", bandcamp: bc("great-spirit-2"), audio: mp3("great-spirit") },
  { album: "fragile", title: "Earth God", dur: "12:27", kind: "land", line: [[.850, .420], [.985, .420]], spotify: "0Y5FnmjMrnbpz75laurcBf", bandcamp: bc("earth-god"), audio: mp3("earth-god") },
  { album: "fragile", title: "Seelengrund", dur: "3:24", kind: "land", line: [[.635, .425], [.690, .413], [.760, .400]], spotify: "66H4PSCVeMbvbwlSyZlnXT", bandcamp: bc("seelengrund"), audio: mp3("seelengrund") },
];
