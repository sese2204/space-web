// Textures are grouped by body and requested on demand, so the first planet is
// not competing with twenty others for bandwidth. Until its image lands, a
// texture samples as black.
export function createTextureQueue(T) {
  const images = new T.ImageLoader().setCrossOrigin('anonymous');
  const groups = new Map();

  /** Returns a loader-like object whose textures belong to `name`. */
  function group(name) {
    const jobs = [];
    groups.set(name, { jobs });
    return {
      load(url) {
        const texture = new T.Texture();
        jobs.push(
          () =>
            new Promise((done) => {
              images.load(
                url,
                (image) => {
                  texture.image = image;
                  texture.needsUpdate = true;
                  done();
                },
                undefined,
                () => {
                  console.warn('[exoscape] texture unavailable', url);
                  done();
                },
              );
            }),
        );
        return texture;
      },
    };
  }
  function start(name) {
    const entry = groups.get(name);
    if (!entry) return Promise.resolve();
    return (entry.ready ??= Promise.all(entry.jobs.map((job) => job())));
  }
  function startAll() {
    return Promise.all([...groups.keys()].map(start));
  }
  /** One body at a time, leaving room for anything the visitor asks for. */
  async function trickle() {
    for (const name of groups.keys()) await start(name);
  }
  return { group, start, startAll, trickle };
}
