function ArtsManager(evalutor_unique_id, default_art, imgs) {

	const ATLAS_SIZE = 512;
	const SIZE_ART = default_art.img.Width;
	const C_W = Math.floor(ATLAS_SIZE / SIZE_ART) * SIZE_ART;
	const C_H = C_W;
	const MAX_CACHES = 4;
	const CENTER_LEFT = 1;
	const CENTER_RIGHT = 2;
	const NONE = 0;
	const FORWARD = 1;
	const BACKWARD = -1;
	const MAX_CELLS = 30; // Или (C_W / SIZE_ART) * (C_H / SIZE_ART)

	let art_loader = null;
	let arts = null;
	let manager = null;
	let handles = null;
	let queue_L1 = null;
	let defaults = null;
	let flyes = null;
	let cur_playlist_index = -1;
	let is_need_init = null;
	let caches = null;
	let queue_id = 0;
	let epoch = 0;

	class Self {

		constructor() {
			manager = new CachesManager();
			art_loader = new Worker(
				{ file: "artbuilder.js" },
				"ConsoplamangerArtLoader"
			);
			imgs.configurateImageLoader(art_loader);
			art_loader.onmessage = (e) => { manager.receiveArtLoader(e.data); };
			defaults = new Map();
		}

		load(playlist_index) {
			cur_playlist_index = playlist_index;
			if (cur_playlist_index > -1) {
				handles = plman.GetPlaylistItems(playlist_index);
			} else {
				handles = null;
			}
			flyes = new Map();
			arts = new Array();
			queue_L1 = new Array();
			manager.clearAll();
			epoch++;
		}

		art(position, is_in_animscrolling) {
			let tmp = this.getArtL1(position);
			if (tmp) return tmp;
			if (!is_in_animscrolling) {
				this.setArtL1(position);
				this.addToProcessingL1(position);
				manager.pushQueuesL1();
			}
			return default_art;
		}

		addToProcessingL1(position) {
			queue_L1.push(position);
		}

		getArtL1(position) {
			return arts[position];
		}

		setArtL1(position, img) {
			if (!img) img = default_art;
			arts[position] = img;
		}
	}

	class CachesManager {

		constructor() {
			is_need_init = true;
			caches = new Array();
			for (let i = 0; i < MAX_CACHES; i++) {
				let c = new Cache(i);
				caches.push(c);
			}
		}

		initialize(pos) {
			if (pos < 0) {
				caches[CENTER_RIGHT].reinit(FORWARD, 0);
			} else if (pos > handles.Count - 1) {
				caches[CENTER_LEFT].reinit(BACKWARD, handles.Count - 1);
			} else {
				const tmp = Math.max(MAX_CELLS, Math.min(handles.Count - MAX_CELLS, pos));
				caches[CENTER_LEFT].reinit(BACKWARD, tmp - 1);
				caches[CENTER_RIGHT].reinit(FORWARD, tmp);
			}
			caches[0].free();
			caches[3].free();
			const cc1 = caches[CENTER_LEFT];
			const cc2 = caches[CENTER_RIGHT];
			let [ lbound, r_, l_, rbound ] = [ ...cc1.getBounds(), ...cc2.getBounds() ];
			LOG(
				"INITIALIZE:",
				"{ " + lbound + " <- " + r_ + " }",
				"{ " + l_ + " -> " + rbound + " }",
				"pos=" + pos
			);
			LOG("= = = = = = = = = = = = = = = = = = = = = = = = = = = = = =");
			if (cc1.reinit_side !== 0 && cc2.reinit_side !== 0) {
				ASSERT(cc2.getLeftBound() - cc1.getRightBound() == 1, "Bounds Error");
			}
			is_need_init = false;
		}

		pushQueuesL1() {
			while (queue_L1.length > 0) {
				const tmp = queue_L1.shift();
				this.proccessArt(tmp, !(queue_L1.length > 0));
			}
		}

		getActualCache(pos) {
			let tmp;
			tmp = caches[CENTER_RIGHT];
			if (tmp.isInside(pos)) return tmp;
			tmp = caches[CENTER_LEFT];
			if (tmp.isInside(pos)) return tmp;
			tmp = null;
			return tmp;
		}

		rotate(pos) {
			let [ lc, cc1, cc2, rc ] = [ ...caches ];
			let [ lbound, r_, l_, rbound ] = [ ...cc1.getBounds(), ...cc2.getBounds() ];
			LOG(
				"START ROTATE:",
				"{ " + lbound + " <- " + r_ + " }",
				"{ " + l_ + " -> " + rbound + " }",
				"pos=" + pos
			);
			if (pos < lbound) {
				LOG("ROTATE BACKWARD (CENTER_LEFT)");
				LOG("free cells: ", "cc1=" + cc1.cells, "cc2=" + cc2.cells);
				[ lc, cc1, cc2, rc ] = [ rc, lc, cc1, cc2 ];
				lc.free();
				cc1.redirect(BACKWARD, cc2);
				if (!cc1.isInside(pos)) {
					LOG("total recache");
					this.clearAll();
					this.initialize(pos);
					return;
				}
				cc2.redirect(FORWARD, cc1);
				if (!cc1.isFull()) lc.free();
				if (!cc2.isFull()) rc.free();
			} else if (pos > rbound) {
				LOG("ROTATE FORWARD (CENTER_RIGHT)");
				LOG("free cells: ", "cc1=" + cc1.cells, "cc2=" + cc2.cells);
				[ lc, cc1, cc2, rc ] = [ cc1, cc2, rc, lc ];
				rc.free();
				cc2.redirect(FORWARD, cc1);
				if (!cc2.isInside(pos)) {
					LOG("total recache");
					this.clearAll();
					this.initialize(pos);
					return;
				}
				cc1.redirect(BACKWARD, cc2);
				if (!cc1.isFull()) lc.free();
				if (!cc2.isFull()) rc.free();
			}
			caches = [ lc, cc1, cc2, rc ];
			[ lbound, r_, l_, rbound ] = [ ...cc1.getBounds(), ...cc2.getBounds() ];
			LOG(
				"END ROTATE:",
				"{ " + lbound + " <- " + r_ + " }",
				"{ " + l_ + " -> " + rbound + " }",
				"pos=" + pos
			);
			LOG("= = = = = = = = = = = = = = = = = = = = = = = = = = = = = =");
			if (cc1.reinit_side !== NONE && cc2.reinit_side !== NONE) {
				ASSERT(cc2.getLeftBound() - cc1.getRightBound() == 1, "Bounds Error");
			}
		}

		proccessArt(pos, is_last) {
			if (is_need_init) {
				this.initialize(pos);
			}
			let c = this.getActualCache(pos);
			if (!c) {
				if (is_last) {
					this.rotate(pos);
					c = this.getActualCache(pos);
				} else {
					return;
				}
			}
			const handle = handles[pos];
			const id = evalutor_unique_id.EvalWithMetadb(handle);
			if (c.has(id)) {
				self.setArtL1(pos, c.createArtObject(id));
				c.expandBounds(pos);
			} else if (defaults.has(id)) {
				c.expandBounds(pos);
			} else {
				this.startArtLoader(pos, handle, id);
			}
		}

		startArtLoader(pos, h, id) {
			let sending_data = {
				type: "PROCESS",
				handle: h, id: id,
				position: pos, playlist: cur_playlist_index, epoch: epoch
			}
			if (flyes.has(id)) {
				flyes.get(id).push(sending_data);
			} else {
				flyes.set(id, [ sending_data ]);
				art_loader.postMessage(sending_data);
			}
		}

		receiveArtLoader(data) {
			const id = data.id;
			const appling = flyes.get(id);
			if (!appling || data.epoch != epoch) return;
			flyes.delete(id);
			for (const a of appling) {
				const c = this.getActualCache(a.position);
				if (!c) continue;
				if (c.has(id)) {
					self.setArtL1(a.position, c.createArtObject(id));
					c.expandBounds(a.position);
				} else if (data.imageData) {
					if (c.setArtObject(data)) {
						self.setArtL1(a.position, c.createArtObject(id));
					}
				} else {
					(!defaults.has(id)) && defaults.set(id, true);
					c.expandBounds(a.position);
				}
			}
			util.repaint();
		}

		clearAll() {
			for (let c of caches) {
				c.free();
			}
			is_need_init = true;
			epoch++;
		}

	}

	class Cache {

		constructor() {
			this.anchor = -1;
			this._confirmed = 0;
			this.reinit_side = NONE;
			this.cells = 0;
			this.has_last_slot = false;
			this.ids = new Map();
			this.free();
		}

		get confirmed() {
			return Math.max(this._confirmed - 1, 0);
		}

		createArtObject(id) {
			if (!this.ids.has(id)) throw new Error("Cache data error");
			return imgs.assignArt(this.ids.get(id), 0, 0);
		}

		setArtObject(data) {
			const id = data.id;
			if (this.ids.has(id)) return true;
			if (this.cells > 0) {
				this.ids.set(id, data.imageData);
				this.cells--;
				this._confirmed++;
				return true;
			} else if (this.has_last_slot) {
				this.ids.set(id, data.imageData);
				this.has_last_slot = false;
				return true;
			}
			return false;
		}

		expandBounds(pos) {
			if (this.reinit_side === NONE || !handles || handles.Count === 0) return;
			pos = Math.min(Math.max(pos, 0), handles.Count - 1);
			if (this.isInside(pos)) {
				if (this.reinit_side > NONE) {
					(pos > this.anchor + this._confirmed) && this._confirmed++;
				} else if (this.reinit_side < NONE) {
					(pos < this.anchor - this._confirmed) && this._confirmed++;
				}
			}
		}

		redirect(dir, neighborCache) {
			if (this.reinit_side !== NONE) {
				if (this.reinit_side === dir) return;
				if (dir === FORWARD) {
					this.anchor = (this.reinit_side === BACKWARD)
						? Math.max(this.anchor - this.confirmed, 0)
						: this.anchor;
				} else if (dir === BACKWARD) {
					this.anchor = (this.reinit_side === FORWARD)
						? Math.min(this.anchor + this.confirmed, handles.Count - 1)
						: this.anchor;
				}
				this.reinit_side = dir;
				return;
			}
			if (!neighborCache || neighborCache.reinit_side === NONE) return;
			const startPos = (dir === FORWARD)
				? neighborCache.anchor + neighborCache.confirmed + 1
				: neighborCache.anchor - neighborCache.confirmed - 1;

			if (startPos >= 0 && startPos < handles.Count) {
				this.reinit_side = dir;
				this.anchor = startPos;
				//this._confirmed = 0;
			}
		}

		reinit(dir, pos) {
			this.free();
			this.reinit_side = dir;
			this.anchor = pos;
		}

		isInside(pos) {
			if (this.reinit_side === NONE) return false;
			const [lb, rb] = this.getBounds();
			return (lb <= pos && pos <= rb);
		}

		getBounds() {
			if (this.reinit_side === FORWARD) {
				const right = Math.min(this.anchor + this.confirmed + this.cells, handles.Count - 1);
				return [this.anchor, right];
			} else if (this.reinit_side === BACKWARD) {
				const left = Math.max(this.anchor - this.confirmed - this.cells, 0);
				return [left, this.anchor];
			}
			return [-1, -1];
		}

		getLeftBound() {
			if (this.reinit_side === FORWARD) {
				return this.anchor;
			} else if (this.reinit_side === BACKWARD) {
				return Math.max(this.anchor - this.confirmed - this.cells, 0);
			}
			return -1;
		}

		getRightBound() {
			if (this.reinit_side === FORWARD) {
				return Math.min(this.anchor + this.confirmed + this.cells, handles.Count - 1);
			} else if (this.reinit_side === BACKWARD) {
				return this.anchor;
			}
			return -1;
		}

		isFull() {
			return this.cells <= 0 && !this.has_last_slot;
		}

		has(id) {
			return this.ids.has(id);
		}

		free() {
			if (this.reinit_side !== NONE && arts) {
				const [lb, rb] = this.getBounds();
				if (lb >= 0 && rb >= lb) {
					arts.fill(null, lb, rb + 1);
				}
			}
			this.anchor = -1;
			this._confirmed = 0;
			this.reinit_side = NONE;
			this.last = { x: 0, y: 0 };
			this.cells = MAX_CELLS - 1;
			this.has_last_slot = true;
			this.ids = new Map();
		}
	}

	function ASSERT(condition, text) {
		if (!condition) throw new Error(text);
	}

	function LOG(...text) {
		console.log(...text);
	}

	const self = new Self();
	return self;
}

