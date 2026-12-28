const test = require("node:test");
const assert = require("node:assert/strict");
const { pictureIn, local, youtube } = require("../electron/thumbnails.js");

test("finds the picture a page names, however it is written", () => {
  const at = "https://example.org/notes/page";
  assert.equal(pictureIn(`<meta property="og:image" content="/a.jpg?x=1&amp;y=2">`, at), "https://example.org/a.jpg?x=1&y=2");
  assert.equal(pictureIn(`<META CONTENT='b.png' NAME='twitter:image' />`, at), "https://example.org/notes/b.png");
  assert.equal(pictureIn(`<meta name=twitter:image content=t.png><meta property=og:image content=o.png>`, at), "https://example.org/notes/o.png");
  assert.equal(pictureIn(`<base href="https://cdn.example.org/x/"><link rel="image_src" href="c.webp">`, at), "https://cdn.example.org/x/c.webp");
  for (const none of ["", "<p>og:image</p>", `<meta property="og:image" content="">`, `<meta property="og:image" content="javascript:alert(1)">`, `<meta property="og:image" content="file:///etc/passwd">`])
    assert.equal(pictureIn(none, at), "");
});
test("a hostile page cannot stall the app", () => {
  const start = Date.now();
  for (const text of ["<meta ", "<meta a=\"", "<meta " + "a".repeat(4900) + ">", "<meta a" + " ".repeat(4900) + ">"])
    pictureIn(text.repeat(Math.ceil((2 * 1024 * 1024) / text.length)), "https://example.org/");
  assert.ok(Date.now() - start < 2000, `${Date.now() - start} ms`);
});
test("knows local addresses from public ones", () => {
  for (const host of ["localhost", "a.localhost", "nas.local", "127.0.0.1", "10.0.0.8", "192.168.1.1", "172.20.0.1", "169.254.169.254", "0.0.0.0", "[::1]", "[fd00::1]", "[fe80::1]"])
    assert.ok(local(host), host);
  for (const host of ["example.org", "8.8.8.8", "172.32.0.1", "192.169.0.1", "10.example.org", "[2606:4700::1111]", "fd-shop.example"])
    assert.ok(!local(host), host);
});
test("recognises YouTube addresses", () => {
  const still = "https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg";
  for (const url of ["https://www.youtube.com/watch?v=jNQXAC9IVRw&t=4", "https://youtu.be/jNQXAC9IVRw?si=x", "https://m.youtube.com/shorts/jNQXAC9IVRw"])
    assert.equal(youtube(url), still);
  for (const url of ["https://www.youtube.com/@someone", "https://notyoutube.com/watch?v=jNQXAC9IVRw", "https://example.org/"]) assert.equal(youtube(url), "");
});
