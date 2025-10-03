/**
 * retrieves the 'Content-Type' header to use given a file extension.
 * accepts:
 * - full file path or basename
 * - extension (with or without dot)
 */
function contentTypeFor(file: string): string {
  const slash = file.indexOf("/");
  if (slash !== -1) file = file.slice(slash + 1);
  const dot = file.lastIndexOf(".");
  if (dot === -1) file = "." + file;
  else if (dot > 0) {
    let entry = fullNames.get(file);
    if (entry) return entry;
    file = file.slice(dot);
  }
  return extensions.get(file) ?? "application/octet-stream";
}
export { contentTypeFor as for };

// special-cased file names
const fullNames = new Map([
  ["rss.xml", "application/rss+xml"],
]);

// this string literal, when minified, is shorter than key-value pairs.
const extensions = new Map(
  ( // deno-fmt-ignore
    '.aac'    + '#' + 'audio/x-aac' + '\n' +
    '.aif'    + '#' + 'audio/x-aiff' + '\n' +
    '.aifc'   + '#' + 'audio/x-aiff' + '\n' +
    '.aiff'   + '#' + 'audio/x-aiff' + '\n' +
    '.asm'    + '#' + 'text/x-asm' + '\n' +
    '.avi'    + '#' + 'video/x-msvideo' + '\n' +
    '.avif'   + '#' + 'image/avif' + '\n' +
    '.bat'    + '#' + 'application/x-msdownload' + '\n' +
    '.c'      + '#' + 'text/x-c' + '\n' +
    '.chat'   + '#' + 'text/x-clover-chatlog' + '\n' +
    '.class'  + '#' + 'application/java-vm' + '\n' +
    '.cmd'    + '#' + 'application/x-msdownload' + '\n' +
    '.com'    + '#' + 'application/x-msdownload' + '\n' +
    '.conf'   + '#' + 'text/plain' + '\n' +
    '.cpp'    + '#' + 'text/x-c' + '\n' +
    '.css'    + '#' + 'text/css' + '\n' +
    '.csv'    + '#' + 'text/csv' + '\n' +
    '.cxx'    + '#' + 'text/x-c' + '\n' +
    '.def'    + '#' + 'text/plain' + '\n' +
    '.diff'   + '#' + 'text/plain' + '\n' +
    '.dll'    + '#' + 'application/x-msdownload' + '\n' +
    '.dmg'    + '#' + 'application/octet-stream' + '\n' +
    '.doc'    + '#' + 'application/msword' + '\n' +
    '.docx'   + '#' + 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' + '\n' +
    '.epub'   + '#' + 'application/epub+zip' + '\n' +
    '.exe'    + '#' + 'application/x-msdownload' + '\n' +
    '.flv'    + '#' + 'video/x-flv' + '\n' +
    '.fbx'    + '#' + 'application/fbx' + '\n' +
    '.gz'     + '#' + 'application/x-gzip' + '\n' +
    '.h'      + '#' + 'text/x-c' + '\n' +
    '.h264'   + '#' + 'video/h264' + '\n' +
    '.hh'     + '#' + 'text/x-c' + '\n' +
    '.htm'    + '#' + 'text/html;charset=utf-8' + '\n' +
    '.html'   + '#' + 'text/html;charset=utf-8' + '\n' +
    '.ico'    + '#' + 'image/x-icon' + '\n' +
    '.ics'    + '#' + 'text/calendar' + '\n' +
    '.in'     + '#' + 'text/plain' + '\n' +
    '.jar'    + '#' + 'application/java-archive' + '\n' +
    '.java'   + '#' + 'text/x-java-source' + '\n' +
    '.jpeg'   + '#' + 'image/jpeg' + '\n' +
    '.jpg'    + '#' + 'image/jpeg' + '\n' +
    '.jpgv'   + '#' + 'video/jpeg' + '\n' +
    '.jxl'    + '#' + 'image/jxl' + '\n' +
    '.js'     + '#' + 'application/javascript;charset=utf-8' + '\n' +
    '.json'   + '#' + 'application/json' + '\n' +
    '.latex'  + '#' + 'application/x-latex' + '\n' +
    '.list'   + '#' + 'text/plain' + '\n' +
    '.log'    + '#' + 'text/plain' + '\n' +
    '.m4a'    + '#' + 'audio/mp4' + '\n' +
    '.man'    + '#' + 'text/troff' + '\n' +
    '.mid'    + '#' + 'audio/midi' + '\n' +
    '.midi'   + '#' + 'audio/midi' + '\n' +
    '.mov'    + '#' + 'video/quicktime' + '\n' +
    '.mp3'    + '#' + 'audio/mpeg' + '\n' +
    '.mp4'    + '#' + 'video/mp4' + '\n' +
    '.msh'    + '#' + 'model/mesh' + '\n' +
    '.msi'    + '#' + 'application/x-msdownload' + '\n' +
    '.obj'    + '#' + 'application/octet-stream' + '\n' +
    '.ogg'    + '#' + 'audio/ogg' + '\n' +
    '.otf'    + '#' + 'application/x-font-otf' + '\n' +
    '.pdf'    + '#' + 'application/pdf' + '\n' +
    '.png'    + '#' + 'image/png' + '\n' +
    '.ppt'    + '#' + 'application/vnd.ms-powerpoint' + '\n' +
    '.pptx'   + '#' + 'application/vnd.openxmlformats-officedocument.presentationml.presentation' + '\n' +
    '.psd'    + '#' + 'image/vnd.adobe.photoshop' + '\n' +
    '.py'     + '#' + 'text/x-python' + '\n' +
    '.rar'    + '#' + 'application/x-rar-compressed' + '\n' +
    '.rss'    + '#' + 'application/rss+xml' + '\n' +
    '.rtf'    + '#' + 'application/rtf' + '\n' +
    '.rtx'    + '#' + 'text/richtext' + '\n' +
    '.s'      + '#' + 'text/x-asm' + '\n' +
    '.pem'    + '#' + 'application/x-pem-file"' + '\n' +
    '.ser'    + '#' + 'application/java-serialized-object' + '\n' +
    '.sh'     + '#' + 'application/x-sh' + '\n' +
    '.sig'    + '#' + 'application/pgp-signature' + '\n' +
    '.silo'   + '#' + 'model/mesh' + '\n' +
    '.svg'    + '#' + 'image/svg+xml' + '\n' +
    '.t'      + '#' + 'text/troff' + '\n' +
    '.tar'    + '#' + 'application/x-tar' + '\n' +
    '.text'   + '#' + 'text/plain' + '\n' +
    '.tgz'    + '#' + 'application/x-gzip' + '\n' +
    '.tif'    + '#' + 'image/tiff' + '\n' +
    '.tiff'   + '#' + 'image/tiff' + '\n' +
    '.torrent'+ '#' + 'application/x-bittorrent' + '\n' +
    '.ttc'    + '#' + 'application/x-font-ttf' + '\n' +
    '.ttf'    + '#' + 'application/x-font-ttf' + '\n' +
    '.txt'    + '#' + 'text/plain' + '\n' +
    '.urls'   + '#' + 'text/uri-list' + '\n' +
    '.v'      + '#' + 'text/x-v' + '\n' +
    '.wav'    + '#' + 'audio/x-wav' + '\n' +
    '.wmv'    + '#' + 'video/x-ms-wmv' + '\n' +
    '.woff2'  + '#' + 'font/woff2' + '\n' +
    '.xls'    + '#' + 'application/vnd.ms-excel' + '\n' +
    '.xlsx'   + '#' + 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' + '\n' +
    '.xml'    + '#' + 'application/xml' + '\n' +
    '.xps'    + '#' + 'application/vnd.ms-xpsdocument' + '\n' +
    + ''
  ).slice(0, -1).split("\n").map((line) => line.split("#") as [string, string]),
);
