function ArtsManager(evalutor_unique_id, default_art, imgs) {

	const ATLAS_SIZE = 1024
	const SIZE_ART = default_art.img.Width;
	const C_W = Math.floor(ATLAS_SIZE / SIZE_ART) * SIZE_ART;
	const C_H = C_W;
	const MAX_CACHES = 4;
	const CENTER_LEFT = 1;
	const CENTER_RIGHT = 2;

	let art_loader = null;
	let arts = null;
	let manager = null;
	let handles = null;
	let queue = null;
	let defaults = null;
	let flyes = null;
	let cur_playlist_index = -1;

	class Self {

		constructor() {
			manager = new CachesManager();
			art_loader = new Worker(
				{ file: "artbuilder.js" },
				"ConsoplamangerArtLoader"
			);
			imgs.configurateImageLoader(art_loader);
			art_loader.onmessage = (e) => { manager.receiveArtImage(e); };
			defaults = new Map();
			flyes = new Map();
		}

		load(playlist_index) {
			cur_playlist_index = playlist_index;
			if (cur_playlist_index > -1) {
				handles = plman.GetPlaylistItems(playlist_index);
			} else {
				handles = null;
			}
			flyes.clear()
			arts = new Array();
			manager.clearAll();
			queue = new Array();
		}

		art(position) {
			let tmp = this.getArtLevel1(position);
			if (tmp) return tmp;
			this.setDefaultArtLvl1(position);
			manager.loadArt(position);
			return default_art;
		}

		getArtLevel1(position) {
			return arts[position];
		}

		setDefaultArtLvl1(position) {
			arts[position] = default_art;
		}
	}

	class CachesManager {

		constructor() {
			this.caches = new Array();
			for (let i = 0; i < MAX_CACHES; i++) {
				let c = new Cache(i);
				this.caches.push(c);
			}
			queue = new Array();
		}

		isInside(c, p) {
			const [ lbound, rbound ] = c.getInfo();
			return (lbound <= p) && (rbound >= p);
		}

		loadArt(position) {
			let cc = null;
			cc = this.caches[CENTER_RIGHT];
			if (cc.innerDirection() == 0) {
				cc.reinitFromLeftBound(position);
			}
			if (this.isInside(cc, position)) {
				this.extractArt(cc, position, CENTER_RIGHT);
				return;
			}
			cc = this.caches[CENTER_LEFT];
			if (cc.innerDirection() == 0) {
				cc.reinitFromRightBound(position);
			}
			if (this.isInside(cc, position)) {
				this.extractArt(cc, position, CENTER_LEFT)
				return;
			}
			this.rotate(position);
			this.loadArt(position);
		}

		rotate(position) {
			let [lc, cc1, cc2, rc ] = [ ...this.caches ];
			if (position < cc1.lbound) {
				[ lc, cc1, cc2, rc ] = [ rc, lc, cc1, cc2 ];
				cc1.reinitFromRightBound(position);
				if (cc2.lbound - cc1.rbound != 1) {
					cc2.free();
					rc.free();
				}
				lc.free();
				this.caches = [ lc, cc1, cc2, rc ];
			} else if (position > cc2.rbound) {
				[ lc, cc1, cc2, rc ] = [ cc1, cc2, rc, lc ];
				cc2.reinitFromLeftBound(position);
				if (cc2.lbound - cc1.rbound != 1) {
					cc1.free();
					lc.free();
				}
				rc.free();
				this.caches = [ lc, cc1, cc2, rc ];
			} else {
				lc.free();
				cc1.free();
				cc2.free();
				rc.free();
				cc2.reinitFromLeftBound(position);
			}
			queue = new Array();
			flyes.clear();
			this.epoch++;
		}

		extractArt(cache, position, cache_index) {
			let handle = handles[position];
			let id = evalutor_unique_id.EvalWithMetadb(handle);
			if (defaults.has(id)) { return; }
			cache.addPositionForL1(id, position);
			if (flyes.has(id)) { return; }
			for (let c of this.caches) {
				if (c.has(id)) {
					cache.setArtImageFromCache(c, id);
					return;
				}
			}
			flyes.set(id, true);
			queue.push({
				type: "PROCESS",
				handle: handle, id: id,
				position: position,
				cur_playlist_index: cur_playlist_index
			});
			if (queue.length == 1) {
				art_loader.postMessage(queue[0]);
			}
		}

		receiveArtImage(event) {
			let data = event.data;
			if (!flyes.has(data.id)) return;
			flyes.delete(data.id);
			for (let c of this.caches) {
				if (this.isInside(c, data.position)) {
					c.setArtImage(data);
				}
			}
			queue.shift();
			if (queue.length > 0) {
				art_loader.postMessage(queue[0]);
			}
		}

		clearAll() {
			for (let c of this.caches) {
				c.free();
			}
		}
	}

	class Cache {

		constructor() {
			this.lbound = -1;
			this.rbound = -1;
			this.reinit_side = 0;
			this.atlas = gdi.CreateImage(C_W, C_H);
			this.cells = (C_W / SIZE_ART) * (C_H / SIZE_ART);
			this.last = { x: 0, y: 0 };
			this.ids = new Map();
			this.applied = new Map();
		}

		getInfo() {
			if (this.reinit_side < 0) {
				return [ this.lbound - this.cells, this.rbound ];
			} else if (this.reinit_side > 0) {
				return [ this.lbound, this.rbound + this.cells ];
			} else {
				return [ -1, -1 ];
			}
		}

		setArtImage(data) {
			let id = data.id;
			if (data.status != "success") {
				defaults.set(id, true);
				this.applied.delete(id);
			} else {
				let img = data.imageData;
				this.drawToAtlas(img, 0, 0, id);
				this.applyL1(id);
			}
		}

		setArtImageFromCache(cache, id) {
			if (!this.ids.has(id)) {
				let pos = cache.getArtPosition(id);
				this.drawToAtlas(cache.atlas, pos.x, pos.y, id);
			}
			this.applyL1(id);
		}

		drawToAtlas(img, posx, posy, id) {
			let a = this.atlas;
			let p = this.last;
			let g = a.GetGraphics();
			g.DrawImage(
				img,
				p.x, p.y, SIZE_ART, SIZE_ART,
				posx, posy, SIZE_ART, SIZE_ART
			);
			a.ReleaseGraphics(g);
			this.ids.set(id, { x: p.x, y: p.y });
			p.x += SIZE_ART;
			if (p.x >= C_W) {
				p.x = 0;
				p.y += SIZE_ART;
			}
			this.cells--;
			img = null;
		}

		innerDirection() {
			return this.reinit_side;
		}

		reinitFromLeftBound(pos) {
			this.reinit_side = 1;
			this.lbound = pos;
			this.rbound = pos;
		}

		reinitFromRightBound(pos) {
			this.reinit_side = -1;
			this.lbound = pos;
			this.rbound = pos;
		}

		has(id) {
			return !!this.ids.has(id);
		}

		getArtPosition(id) {
			return this.ids.get(id);
		}

		addPositionForL1(id, pos) {
			if (this.applied.has(id)) {
				this.applied.get(id).push(pos);
			} else {
				let tmp = new Array();
				tmp.push(pos);
				this.applied.set(id, tmp);
			}
		}

		applyL1(id) {
			let p = this.ids.get(id);
			let a = this.atlas;
			for (let index of this.applied.get(id)) {
				arts[index] = imgs.assignArt(a, p.x, p.y);
			}
			if (this.reinit_side < 0) {
				this.lbound = Math.min(this.lbound, ...this.applied.get(id));
			} else {
				this.rbound = Math.max(this.rbound, ...this.applied.get(id));
			}
			this.applied.delete(id);
		}

		free() {
			if (this.lbound >= 0) {
				if (this.rbound >= this.lbound) {
					arts.fill(null, this.lbound, this.rbound + 1);
				}
			}
			this.lbound = -1;
			this.rbound = -1;
			this.reinit_side = 0;
			this.last = { x: 0, y: 0 };
			this.cells = (C_W / SIZE_ART) * (C_H / SIZE_ART);
			this.ids.clear();
			this.applied.clear()
		}
	}

	const self = new Self();
	return self;
}
