// Artifacts used to be a central system in the old data-driven website.
// Now, it simply refers to one of these link presets. Every project has
// one canonical URL, which the questions page can refer to with `@id`.
type Artifact = [title: string, url: string, type: ArtifactType];
type ArtifactType = "music" | "game" | "project" | "video";

// deno-fmt-ignore
export const artifactMap: Record<string, Artifact> = {
  // 2025
  "in-the-summer": ["in the summer", "/in-the-summer", "music"],
  "waterfalls": ["waterfalls", "/waterfalls", "music"],

  // cotyledon
  "aaaaaaaaa": ["aaaaaaaaa", "", "music"],
  "dice-roll": [ "thursday dice roll", "/file/2019/thursday-dice-roll/thursday-dice-roll.mp4", "video"],
  "elemental-4": ["elemental 4", "/file/2020/elemental4-rewrite", "game"],
  "elemental-lite": ["elemental lite", "/file/2019/elemental-lite-1.7", "game"],
  "elemental4": ["elemental 4", "/file/2020/elemental4-rewrite", "game"],
  "g-is-missing": ["g is missing", "https://paperclover.net/file/2023/g%20is%20missing/g%20is%20missing.mp4", "music"],
  "hatred-island": ["hatred island", "/file/2017/hatred%20island", "game"],
  "i-got-this-thing": [ "i got this thing", "/file/2021/i-got-this-thing/i-got-this-thing.mp4", "video"],
  "im-18-now": ["i'm 18 now", "", "music"],
  "iphone-15-review": [ "iphone 15 review", "/file/2023/iphone%2015%20review/iphone-15-review.mp4", "video"],
  "its-snowing": ["it's snowing", "https://paperclover.net/file/2022/its-snowing/it's%20snowing.mp4", "video"],
  "lolzip": ["lol.zip", "", "project"],
  "math-problem": [ "thursday math problem", "/file/2019/thursday-math-problem/thursday-math-problem.mp4", "video"],
  "mayday": ["mayday", "/file/2022/mayday/mayday.mp4", "music"],
  "money-visual-cover": [ "money visual cover", "/file/2021/money-visual-cover/money-visual-cover.mp4", "video"],
  "mystery-of-life": [ "mystery of life", "/file/2022/mystery-of-life/mystery-of-life.mp4", "music"],
  "phoenix-write": ["Pheonix, WRITE!", "/file/2021/phoenix-write", "game"],
  "phoenix-write-soundtrack": [ "Phoenix, WRITE! soundtrack", "/file/2021/phoenix-write/OST", "music"],
  "programming-comparison": [ "thursday programming language comparison", "", "video"],
  "test-video-1": ["test video 1", "/file/2017/test-video1.mp4", "video"],
  "throw-soundtrack": [ "throw soundtrack", "/file/2019/throw/soundtrack", "music"],
  "top-10000-bread": [ "top 10000 bread", "https://paperclover.net/file/2021/top-10000-bread/output.mp4", "video"],
  "volar": [ "volar visual cover", "/file/2019/volar-visual-cover/volar.mp4", "video" ],
  "wpm": [ "how to read 500 words per minute", "/file/2019/how-to-read-500-words-per-minute/how-to-read-500-words-per-minute.mp4", "video"],
};
