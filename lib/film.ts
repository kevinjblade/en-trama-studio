/** Videos that can be watched without leaving the app, and the address of each site's own player. */
export type Film = { src: string; link: string; site: string; wide: boolean };

export function filmOf(address: string): Film | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const at = url.pathname.split("/").filter(Boolean);
  const film = (src: string, site: string, wide = true) => ({ src, link: address, site, wide });
  if (host === "youtu.be" || host === "youtube.com" || host === "youtube-nocookie.com") {
    const short = at[0] === "shorts";
    const id = host === "youtu.be" ? at[0] : url.searchParams.get("v") || (["shorts", "embed", "live"].includes(at[0]) ? at[1] : "");
    if (!/^[\w-]{11}$/.test(id || "")) return null;
    const [, h = 0, m = 0, s = 0] = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(url.searchParams.get("t") || url.searchParams.get("start") || "") || [];
    const start = +h * 3600 + +m * 60 + +s;
    return film(`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${start ? `&start=${start}` : ""}`, "YouTube", !short);
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const n = at.findIndex((x) => /^\d{5,}$/.test(x));
    if (n < 0) return null;
    // An unlisted video carries a second code, without which it does not play.
    const code = /^[0-9a-f]{8,}$/.test(at[n + 1] || "") ? at[n + 1] : url.searchParams.get("h");
    return film(`https://player.vimeo.com/video/${at[n]}?autoplay=1&dnt=1${code ? `&h=${encodeURIComponent(code)}` : ""}`, "Vimeo");
  }
  if (host === "instagram.com") {
    const n = at.findIndex((x) => ["p", "reel", "reels", "tv"].includes(x));
    if (n < 0 || !/^[\w-]{5,}$/.test(at[n + 1] || "")) return null;
    return film(`https://www.instagram.com/${at[n] === "reels" ? "reel" : at[n]}/${at[n + 1]}/embed/`, "Instagram", false);
  }
  if (host === "tiktok.com") {
    const id = /^@[^/]*\/video\/(\d{8,})/.exec(at.join("/"))?.[1];
    return id ? film(`https://www.tiktok.com/player/v1/${id}?autoplay=1&rel=0`, "TikTok", false) : null;
  }
  return null;
}
/** Kinds of video file that the app's own player reads. */
export const watchable = (file?: string) => /\.(mp4|webm|m4v|mov|ogv)$/i.test(file || "");

/** The title and maker of a video, as its site gives them to anyone who embeds it. */
export async function aboutFilm(address: string): Promise<{ title: string; author: string } | null> {
  try {
    if (window.entrama) return await window.entrama.about(address);
    const site = filmOf(address)?.site;
    const ask = { YouTube: "https://www.youtube.com/oembed?format=json&url=", Vimeo: "https://vimeo.com/api/oembed.json?url=" }[site || ""];
    if (!ask) return null;
    const answer = await fetch(ask + encodeURIComponent(address), { credentials: "omit", signal: AbortSignal.timeout(6000) });
    const { title, author_name } = await answer.json();
    return { title: String(title || ""), author: String(author_name || "") };
  } catch {
    return null;
  }
}
