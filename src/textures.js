// Textures are grouped by body and requested on demand, so the first planet is
// not competing with twenty others for bandwidth. A `lazy` group waits until it
// is asked for by name. Until its image lands, a texture samples as black, or as
// the plain colour given to `hold`.
export function createTextureQueue(T) {
  const images = new T.ImageLoader().setCrossOrigin('anonymous');
  const groups = new Map();

  /** Returns a loader-like object whose textures belong to `name`. The files
   *  listed in `first` are what the body cannot be shown without. */
  function group(name, { lazy = false, first = [] } = {}) {
    const jobs = [];
    groups.set(name, { jobs, lazy });
    return {
      load(url) {
        const texture = new T.Texture();
        const fetchImage = () =>
          new Promise((done) => {
            images.load(
              url,
              (image) => {
                // Graphics memory was sized for the stand-in colour.
                if (texture.image) texture.dispose();
                texture.image = image;
                texture.needsUpdate = true;
                done();
              },
              undefined,
              () => {
                console.warn('[exoscape] texture unavailable', url);
                ready = undefined; // ask again on the next visit
                done();
              },
            );
          });
        let ready;
        jobs.push({ urgent: first.some((file) => url.endsWith('/' + file)), run: () => (ready ??= fetchImage()) });
        return texture;
      },
    };
  }
  /** A plain colour to show until the image lands. */
  function hold(texture, colour) {
    texture.image = new ImageData(new Uint8ClampedArray([colour >> 16, (colour >> 8) & 255, colour & 255, 255]), 1, 1);
    texture.needsUpdate = true;
  }
  const run = (jobs) => Promise.all(jobs.map((job) => job.run()));
  /** Only the files a body cannot do without, or all when it names none. */
  function glimpse(name) {
    const jobs = groups.get(name)?.jobs || [];
    const urgent = jobs.filter((job) => job.urgent);
    return run(urgent.length ? urgent : jobs);
  }
  const start = (name) => glimpse(name).then(() => run(groups.get(name)?.jobs || []));
  const eager = () => [...groups.keys()].filter((name) => !groups.get(name).lazy);
  const startAll = () => Promise.all(eager().map(start));
  /** One body at a time while `free` allows it, leaving room for anything the
   *  visitor asks for. Can be called again to pick up where it stopped. */
  async function trickle(free) {
    for (const name of eager()) {
      if (!free()) return;
      await start(name);
    }
  }
  return { group, hold, glimpse, start, startAll, trickle };
}
