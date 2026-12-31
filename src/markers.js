// Surface POI markers: small DOM buttons projected onto the canvas each frame,
// anchored to lat/lon points on a body. They fade based on whether the point
// faces the camera and we're parked at the owning station.
function latLon(THREE, lat, lon, R) {
  const la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
  return new THREE.Vector3(
    R * Math.cos(la) * Math.cos(lo),
    R * Math.sin(la),
    -R * Math.cos(la) * Math.sin(lo)
  );
}

export function createMarkers(THREE, labelHost, placed, onSelect, onSelectBody) {
  const labels = [];
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion();

  // Project names in the overview so small bodies have usable targets too.
  const destinations = placed.filter(({ body }) => !body.parentNav && body.id !== 'moon')
    .map(({ body, group }, index) => {
      const button = document.createElement('button');
      button.className = 'body-label';
      button.textContent = body.label;
      button.hidden = true;
      button.onclick = () => onSelectBody(body.navIndex);
      labelHost.append(button);
      return { button, group, radius: body.render.radius, above: index % 2 };
    });

  // `placed` items: { body, group } — only those with pois get markers.
  for (const { body, group } of placed) {
    const pois = body.pois;
    if (!pois) continue;
    const R = body.render.radius;
    for (const p of pois) {
      const local = latLon(THREE, p.lat, p.lon, R * 1.008);
      const anchor = new THREE.Object3D();
      anchor.position.copy(local);
      group.add(anchor);

      const el = document.createElement('button');
      el.title = p.sub;
      el.setAttribute('aria-label', p.name + ' 촬영 기록 보기');
      el.className = 'poi-marker';
      const dot = document.createElement('span');
      dot.className = 'poi-dot';
      const tag = document.createElement('span');
      tag.className = 'poi-tag';
      tag.textContent = p.name;
      el.append(dot, tag);
      el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      el.addEventListener('click', (ev) => { ev.stopPropagation(); onSelect(p); });
      labelHost.appendChild(el);

      labels.push({ el, tag, anchor, group, stationIdx: body.navIndex, normal: local.clone().normalize() });
    }
  }

  // `clear` is the part of the screen the panels leave free. Markers keep to it.
  function update(camera, targetStation, flying, w, h, clear) {
    const occupied = [], tags = [];
    const focal = h / (2 * Math.tan(camera.fov * Math.PI / 360));
    const centres = targetStation || flying ? [] : destinations.map(({ group }) => {
      const p = group.getWorldPosition(v1).project(camera);
      return [(p.x + 1) * w / 2, (1 - p.y) * h / 2];
    });
    for (const [index, { button, group, radius, above }] of destinations.entries()) {
      if (targetStation || flying) {
        if (!button.hidden) button.hidden = true;
        continue;
      }
      const world = group.getWorldPosition(v1);
      const reach = radius * group.scale.x * focal / camera.position.distanceTo(world) + 30;
      const p = world.project(camera);
      const x = (p.x + 1) * w / 2, y = (1 - p.y) * h / 2;
      // Prefer the usual side, then try the other before giving up.
      const side = [above, !above].find(up => {
        const at = y + (up ? -reach : reach);
        // A name must not sit on a different planet, where it would mislabel it.
        return at > 20 && at < h - 20 &&
          !centres.some(([a,b], i) => i !== index && Math.abs(x-a) < 24 && Math.abs(at-b) < 20) && !occupied.some(([a,b]) => Math.abs(x-a) < 43 && Math.abs(at-b) < 26);
      });
      button.hidden = side === undefined || Math.abs(p.z) > 1 || x < 10 || x > w-10;
      if (!button.hidden) {
        const at = y + (side ? -reach : reach);
        occupied.push([x,at]);
        button.classList.toggle('above', !!side);
        button.style.transform = 'translate(' + x + 'px,' + at + 'px) translate(-50%, -50%)';
      }
    }
    for (let i = 0; i < labels.length; i++) {
      const L = labels[i];
      const wp = L.anchor.getWorldPosition(v1);
      const wn = v2.copy(L.normal).applyQuaternion(L.group.getWorldQuaternion(q1));
      const toCam = v3.copy(camera.position).sub(wp).normalize();
      const facing = wn.dot(toCam);
      const onStation = targetStation === L.stationIdx && !flying;
      const proj = wp.project(camera); // wp (=v1) is mutated to NDC here
      const x = (proj.x * 0.5 + 0.5) * w, y = (-proj.y * 0.5 + 0.5) * h;
      const inView = proj.z < 1 && x > clear.left + 8 && x < clear.right - 8 && y > clear.top + 12 && y < clear.bottom - 12;
      let op = 0;
      if (onStation && inView && facing > 0.04) op = Math.min(1, (facing - 0.04) * 3.4);
      L.el.disabled = op <= 0.45;
      if (op > 0.01) {
        L.el.style.transform = 'translate(' + x + 'px, ' + y + 'px) translateY(-50%)';
        L.el.style.opacity = op;
        L.el.style.pointerEvents = op > 0.45 ? 'auto' : 'none';
        // Take the roomier side, then the other; with neither, keep the dot alone.
        const wide = L.width ||= L.tag.offsetWidth + 22;
        const middle = (clear.left + clear.right) / 2;
        const side = [x > middle, x <= middle].find(flip => {
          const a = flip ? x - wide : x, b = flip ? x : x + wide;
          return a > clear.left && b < clear.right && !tags.some(t => a < t[1] + 6 && b > t[0] - 6 && Math.abs(y - t[2]) < 34);
        });
        if (side !== undefined) tags.push(side ? [x - wide, x, y] : [x, x + wide, y]);
        L.el.classList.toggle('bare', side === undefined);
        L.el.classList.toggle('flip', side ?? x > middle);
      } else if (L.el.style.opacity !== '0') {
        L.el.style.opacity = '0';
        L.el.style.pointerEvents = 'none';
        L.el.style.transform = 'translate(-9999px,-9999px)';
      }
    }
  }

  return { labels, update };
}
