function ArtsManager(evalutor_unique_id, default_art, imgs) {

	const ATLAS_SIZE = 512;
	const SIZE_ART = default_art.img.Width;
	const C_W = Math.floor(ATLAS_SIZE / SIZE_ART) * SIZE_ART;
	const C_H = C_W;
	const NONE = 0;
	const FORWARD = 1;
	const BACKWARD = -1;
	const MAX_CELLS = (C_W / SIZE_ART) * (C_H / SIZE_ART);

	let art_loader = null;
	let arts = null;
	let manager = null;
	let filler = null;
	let handles = null;
	let defaults = null;
	let flyes = null;
	let cur_playlist_index = -1;
	let queue = null;
	let generation = 0;

	class Self {

		constructor() {
			manager = new CachesManager();
			filler = new CacheFiller();
			art_loader = new Worker(
				{ file: "artbuilder.js" },
				"ConsoplamangerArtLoader"
			);
			imgs.configurateImageLoader(art_loader);
			art_loader.onmessage = (e) => { manager.receiveArtLoader(e.data); };
			defaults = new Map();
			defaults.set(null, true);
			defaults.set("", true);
			queue = new Array();
			flyes = new Map();
		}

		load(playlist_index) {
			if (filler) filler.stop();
			cur_playlist_index = playlist_index;
			if (cur_playlist_index > -1) {
				handles = plman.GetPlaylistItems(playlist_index);
			} else {
				handles = null;
			}
			flyes.clear()
			arts = new Array();
			queue.length = Math.min(queue.length, 1);
			manager.initCaches(NaN);
		}

		art(position, is_in_animscrolling) {
			if (is_in_animscrolling) {
				filler.pause();
				return arts[position] || [ default_art ];
			}
			if (!manager.isInside(position)) manager.rotate(position);
			let img = arts[position];
			if (img) {
				if (flyes.size === 0) filler.schedule(position);
				return img;
			}
			filler.pause();
			const id = evalutor_unique_id.EvalWithMetadb(handles[position]);
			if (flyes.has(id)) {
				flyes.get(id).push(position);
			} else {
				flyes.set(id, [ position ]);
				manager.loadArt(position, id).then((data) => {
					const [ img, gen ] = [ data.img, data.gen ];
					const applying = flyes.has(id) ? flyes.get(id) : null;
					if (!applying) return;
					flyes.delete(id);
					if (generation != gen) return;
					for (let i of applying) {
						this.setArt(i, manager.processArt(i, id, img));
					}
					util.repaint();
				}).catch((e) => {
				});
			}
			this.setArt(position);
			return arts[position];
		}

		shift(start, delta) {
			arts = new Array();
			handles = plman.GetPlaylistItems(cur_playlist_index);
			if (!(manager.isInside(start) && manager.isInside(start + delta))) {
				manager.initCaches(NaN);
			}
		}

		setArt(position, img) {
			if (!img) img = default_art;
			arts[position] = [ img ];
		}
	}

	class CachesManager {

		constructor() {
			this.lc = new Cache();
			this.cc1 = new Cache();
			this.cc2 = new Cache();
			this.rc = new Cache();
		}

		isInside(pos) {
			const [ lb, rb ] = [ this.cc1.left_bound, this.cc2.right_bound ];
			return pos >= lb && pos <= rb;
		}

		getCacheByPosition(pos) {
			for (let c of [ this.cc2, this.cc1 ]) {
				let [ lb, rb ] = [ c.left_bound, c.right_bound ];
				if (pos >= lb && pos <= rb) return c;
			}
			if (pos < this.cc1.left_bound) {
				if (this.lc.side == NONE) {
					this.cc1.freeze();
					this.lc.reinit(BACKWARD, this.cc1.left_bound - 1);
				}
				return isInsideCache(pos, this.lc);
			}
			if (pos > this.cc2.right_bound) {
				if (this.rc.side == NONE) {
					this.cc2.freeze();
					this.rc.reinit(FORWARD, this.cc2.right_bound + 1);
				}
				return isInsideCache(pos, this.rc);
			}
		}

		rotate(pos) {
			/*
			LOG("= = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =");
			LOG("START ROTATE",
				"{ " + this.cc1.left_bound + " - " + this.cc1.right_bound + "}",
				"{ " + this.cc2.left_bound + " - " + this.cc2.right_bound + "}",
				"pos =" + pos
			);
			*/
			const [ lbound, rbound ] = [ this.cc1.left_bound, this.cc2.right_bound ];
			if (pos < lbound) {
				[ this.lc, this.cc1, this.cc2, this.rc ] = [ this.rc, this.lc, this.cc1, this.cc2 ];
				this.lc.free();
				if (this.cc1.side == NONE) {
					this.cc1.reinit(BACKWARD, this.cc2.left_bound - 1);
				}
				if (isInsideCache(pos, this.cc1)) {
					this.cc2.redirect(FORWARD, this.cc1.right_bound + 1);
					if (!this.cc2.is_frozen) this.rc.free();
				} else {
					this.initCaches(pos);
				}
			} else if (pos > rbound) {
				[ this.lc, this.cc1, this.cc2, this.rc ] = [ this.cc1, this.cc2, this.rc, this.lc ];
				this.rc.free();
				if (this.cc2.side == NONE) {
					this.cc2.reinit(FORWARD, this.cc1.right_bound + 1);
				}
				if (isInsideCache(pos, this.cc2)) {
					this.cc1.redirect(BACKWARD, this.cc2.left_bound - 1);
					if (!this.cc1.is_frozen) this.lc.free();
				} else {
					this.initCaches(pos);
				}
			} else {
				this.initCaches(pos);
			}
			/*
			LOG("END ROTATE",
				"{ " + this.cc1.left_bound + " - " + this.cc1.right_bound + "}",
				"{ " + this.cc2.left_bound + " - " + this.cc2.right_bound + "}",
				"pos =" + pos
			);
			if (this.cc1.reinit_side != NONE && this.cc2.reinit_side != NONE) {
				ASSERT(this.cc2.left_bound - this.cc1.right_bound == 1, "ASSERT Error");
			}
			*/
		}

		loadArt(pos, id) {
			return new Promise((resolve, reject) => {
				if (pos < 0 || pos >= handles.Count) {
					reject(new Error("Invalid position: " + pos));
					return;
				}
				if (defaults.has(id)) {
					resolve({ img: default_art, gen: generation });
					return;
				}
				const target_cache = this.getCacheByPosition(pos);
				const caches_to_check = [target_cache, this.cc1, this.cc2, this.lc, this.rc];
				for (const cache of caches_to_check) {
					if (cache && cache.hasArtObject(id)) {
						resolve({ img: cache.createArtObject(id), gen: generation });
						return;
					}
				}
				queue.push({
					type: "PROCESS",
					handle: handles[pos],
					id: id,
					playlist: cur_playlist_index,
					resolve: resolve,
					reject: reject
				});
				if (queue.length == 1) {
					this.sendNextTask();
				}
			});
		}

		processArt(pos, id, img) {
			let cache = this.getCacheByPosition(pos);
			if (!cache) return default_art;
			cache.expandBounds(pos);
			if (!img && !defaults.has(id)) {
				defaults.set(id, true);
			}
			if (defaults.has(id)) {
				return default_art;
			}
			if (!cache.hasArtObject(id)) {
				cache.setArtObject(id, img);
			}
			return cache.createArtObject(id);
		}

		receiveArtLoader(data) {
			const task = queue.shift();
			if (!task) return;
			const [ resolve, reject ] = [ task.resolve, task.reject ];
			resolve({img: data.imageData, gen: generation});
			this.sendNextTask();
		}

		sendNextTask() {
			if (queue.length == 0) {
				if (filler) filler.resume();
				return;
			}
			const task = queue[0];
			art_loader.postMessage({
				type: task.type,
				handle: task.handle, id: task.id,
				playlist: task.playlist
			});
		}

		initCaches(pos) {
			if (filler) filler.stop();
			if (isNaN(pos)) {
				this.cc1.free();
				this.cc2.free();
			} else {
				const tmp = Math.max(MAX_CELLS, Math.min(handles.Count - MAX_CELLS, pos));
				this.cc1.reinit(BACKWARD, tmp - 1);
				this.cc2.reinit(FORWARD, tmp);
			}
			this.lc.free();
			this.rc.free();
			flyes.clear();
			/*
			LOG("initialize",
				"{ " + this.cc1.left_bound + " - " + this.cc1.right_bound + "}",
				"{ " + this.cc2.left_bound + " - " + this.cc2.right_bound + "}",
				"pos =" + pos
			);
			*/
			generation++;
		}

	}

	class Cache {

		constructor() {
			this.anchor = NaN;
			this.confirmed = 0;
			this.reinit_side = NONE;
			this.cells = 0;
			this.has_last_slot = false;
			this.ids = new Map();
			this.atlas = gdi.CreateImage(C_W, C_H);
			this.last = { x: 0, y: 0 };
			this.ice_state = false;
			this.free();
		}

		get side() {
			return this.reinit_side
		}

		get left_bound() {
			if (this.reinit_side > NONE) {
				return this.anchor;
			} else if (this.ice_state) {
				return clamp_pls(this.anchor - this.confirmed + 1);
			} else {
				return clamp_pls(this.anchor - this.confirmed - this.cells + 1);
			}
		}

		get right_bound() {
			if (this.reinit_side < NONE) {
				return this.anchor;
			} else if (this.ice_state) {
				return clamp_pls(this.anchor + this.confirmed - 1);
			} else {
				return clamp_pls(this.anchor + this.confirmed + this.cells - 1);
			}
		}

		get conservative_bounds() {
			if (this.reinit_side > NONE) {
				return [ this.anchor, clamp_pls(this.anchor + this.confirmed - 1) ];
			} else if (this.reinit_side < NONE) {
				return [ clamp_pls(this.anchor - this.confirmed + 1), this.anchor ];
			} else {
				return [ NaN, NaN ];
			}
		}

		get is_frozen() {
			return this.ice_state;
		}

		freeze() {
			if (this.ice_state) return;
			this.confirmed = Math.max(1, this.confirmed + this.cells);
			this.ice_state = true;
		}

		hasArtObject(id) {
			return this.ids.has(id);
		}

		createArtObject(id) {
			const tmp = this.ids.get(id);
			return imgs.assignArt(this.atlas, tmp.x, tmp.y);
		}

		setArtObject(id, img) {
			if (this.cells > 0) {
				this.drawToAtlas(id, img);
				this.cells--;
			}
		}

		redirect(dir, start) {
			if (this.reinit_side == NONE) {
				this.reinit(dir, start);
			} else {
				if (dir == NONE) {
					this.free();
				}
				if (this.reinit_side > NONE) {
					if (dir > NONE) return;
					this.anchor = this.anchor + (
						(dir < NONE) ? this.confirmed : 0
					) + (
						(this.ice_state) ? 0 : this.cells
					) - 1
				} else {
					if (dir < NONE) return;
					this.anchor = this.anchor - (
						(dir > NONE) ? this.confirmed : 0
					) - (
						(this.ice_state) ? 0 : this.cells
					) + 1
				}
			}
			this.reinit_side = dir;
		}

		reinit(dir, start) {
			this.free();
			this.reinit_side = dir;
			this.anchor = start;
		}

		expandBounds(pos) {
			if (this.ice_state) return;
			if (this.reinit_side === NONE || !handles || handles.Count === 0) return;
			if (isInsideCache(pos, this)) {
				if (this.reinit_side > NONE) {
					this.confirmed++;
				} else if (this.reinit_side < NONE) {
					this.confirmed++;
				}
			}
		}

		drawToAtlas(id, img) {
			let tmp = {
				x: img.srcx !== undefined ? img.srcx : (img.x ? img.x : 0),
				y: img.srcy !== undefined ? img.srcy : (img.y ? img.y : 0)
			};
			this.ids.set(id, { x: this.last.x, y: this.last.y });
			let a = this.atlas;
			let g = a.GetGraphics();
			g.DrawImage(
				img.img ? img.img : img,
				this.last.x, this.last.y, SIZE_ART, SIZE_ART,
				tmp.x, tmp.y, SIZE_ART, SIZE_ART
			);
			a.ReleaseGraphics(g);
			this.last.x += SIZE_ART;
			if (this.last.x >= C_W) {
				this.last.y += SIZE_ART;
				this.last.x = 0;
			}
		}

		free() {
			if (this.reinit_side !== NONE && arts) {
				const [ lb, rb ] = [ ...this.conservative_bounds ];
				if (lb >= 0 && rb >= lb) {
					arts.fill(null, lb, rb + 1);
				}
			}
			this.anchor = NaN;
			this.confirmed = 0;
			this.reinit_side = NONE;
			this.cells = Math.max(MAX_CELLS, 0);
			this.last = { x: 0, y: 0 };
			this.ice_state = false;
			this.ids = new Map();
		}
	}

	class CacheFiller {

		get DELAY_START() { return 150; }
		get DELAY_STEP() { return 15; }

		get is_can_work() {
			return (
				this._is_active &&
				!this._is_paused &&
				handles && handles.Count > 0 &&
				queue.length === 0 &&
				flyes.size === 0
			);
		}

		get bounds() {
			if (!handles || handles.Count === 0 || manager.cc1.side === NONE) {
				return null;
			}
			const left = (manager.lc.side !== NONE)
				? manager.lc.left_bound
				: manager.cc1.left_bound - 1;
			const right = (manager.rc.side !== NONE)
				? manager.rc.right_bound
				: manager.cc2.right_bound + 1;

			return [ clamp_pls(left), clamp_pls(right) ];
		}

		set timer(fn_or_null) {
			if (this._timer) {
				this._timer();
				this._timer = null;
			}
			if (fn_or_null) {
				this._timer = fn_or_null;
			}
		}

		constructor() {
			this._is_active = false;
			this._is_paused = false;
			this._origin = NaN;
			this._offset = 0;
			this._dir = 1;
			this._timer = null;
			this._in_flight = false;
		}

		schedule(origin_pos) {
			if (origin_pos !== undefined && !isNaN(origin_pos)) {
				if (this._origin !== origin_pos) {
					this._origin = origin_pos;
					this._offset = 0;
					this._dir = 1;
				}
			}
			this._is_active = true;
			this._is_paused = false;
			this.timer = util.timeout(() => {
				this.timer = null;
				this.step();
			}, this.DELAY_START);
		}

		pause() {
			this._is_paused = true;
			this.timer = null;
		}

		resume() {
			if (!this._is_active || !this._is_paused) return;
			this._is_paused = false;
			if (!this._in_flight && !this._timer) {
				this.step();
			}
		}

		stop() {
			this._is_active = false;
			this._is_paused = false;
			this._in_flight = false;
			this._origin = NaN;
			this._offset = 0;
			this._dir = 1;
			this.timer = null;
		}

		_nextCandidate(left_limit, right_limit) {
			if (isNaN(this._origin)) {
				this._origin = Math.floor((left_limit + right_limit) / 2);
			}
			const base = util.limit(left_limit, this._origin, right_limit);

			while (true) {
				const pos = base + (this._offset * this._dir);
				const out_left = (base - this._offset) < left_limit;
				const out_right = (base + this._offset) > right_limit;

				if (out_left && out_right) return -1;

				if (this._offset === 0) {
					this._offset = 1;
					this._dir = 1;
				} else if (this._dir === 1) {
					this._dir = -1;
				} else {
					this._dir = 1;
					this._offset++;
				}

				if (pos >= left_limit && pos <= right_limit && !arts[pos]) {
					return pos;
				}
			}
		}

		step() {
			if (!this.is_can_work || this._in_flight) return;

			const current_bounds = this.bounds;
			if (!current_bounds) {
				this.stop();
				return;
			}

			const [ left_limit, right_limit ] = current_bounds;
			const target_pos = this._nextCandidate(left_limit, right_limit);

			if (target_pos < 0) {
				this.stop();
				return;
			}

			const id = evalutor_unique_id.EvalWithMetadb(handles[target_pos]);

			this._in_flight = true;
			manager.loadArt(target_pos, id).then((data) => {
				this._in_flight = false;
				if (!this._is_active || generation !== data.gen) return;

				self.setArt(target_pos, manager.processArt(target_pos, id, data.img));

				if (this.is_can_work) {
					this.timer = util.timeout(() => {
						this.timer = null;
						this.step();
					}, this.DELAY_STEP);
				}
			}).catch(() => {
				this._in_flight = false;
			});
		}
	}

	function clamp_pls(pos) {
		return Math.max(0, Math.min(handles.Count - 1, pos));
	}

	function isInsideCache(pos, c) {
		const [lb, rb] = [ c.left_bound, c.right_bound];
		if (pos >= lb && pos <= rb) return c;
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