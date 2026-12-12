/**
Менеджер кэша обложек.
@param {FbTitleFormat} evalutor_unique_id: Объект для вычисления уникального ID альбома. Если альбома нет, возращает результат в формате `[%artist% -] $meta(title)`.
@param {Object} default_art: Объект с полями `{ img, x, y, w, h, srcx, srcy }`. Обложка по-умолчанию.
@param {Object} imgs: Вспомогательный объект для работы с изображениями.
*/
function ArtsManager(evalutor_unique_id, default_art, imgs) {

	const ATLAS_SIZE = 1024 // Размер атласа.
	const SIZE_ART = default_art.img.Width; // Размер одной обложки (всегда квадрат). Типичный размер - 48 пикселей.
	const C_W = Math.floor(ATLAS_SIZE / SIZE_ART) * SIZE_ART; // Актуальный размер атласа. Не должен быть больше ATLAS_SIZE пикселей.
	const C_H = C_W; // Если вдруг я захочу изменить размер атласа.
	const MAX_CACHES = 4;
	const CENTER_LEFT = 1;
	const CENTER_RIGHT = 2;

	let art_loader = null; // Общий объект воркера для загрузки обложек.
	let arts = null; // Массив-кэш первого уровня.
	let manager = null; // Кэш второго уровня. Содержит объекты Cache.
	let handles = null; // Объект FbMetadbHandleList.
	let queue = null; // Очередь загрузки обложек для Воркера.
	let defaults = null; // Словарь альбомов, для которых заданы обложка по умолчанию.
	let flyes = null; // Словарь задач в процессе обработки Воркером (в полете).

	class Self {

		constructor() {
			manager = new CachesManager();
			art_loader = new Worker(
				{ file: "artbuilder.js" },
				"ConsoplamangerArtLoader"
			);
			imgs.configurateImageLoader(art_loader);
			art_loader.onmessage = (e) => { manager.receiveArtImage(e); };
			defaults = new Map(); // Формат id = true
			flyes = new Map(); // Формат id = true
		}

		load(playlist_index) {
			handles = plman.GetPlaylistItems(playlist_index);
			flyes.clear()
			arts = new Array();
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
			this.epoch = 0; // Текущая эпоха кэша.
			queue = new Array();
		}

		loadArt(position) {
			function is_inside(c, p) {
				const [ lbound, rbound ] = c.getInfo();
				return (lbound <= p) && (rbound >= p);
			}
			let cc = null;
			cc = this.caches[CENTER_RIGHT];
			if (cc.innerDirection() == 0) {
				cc.reinitFromLeftBound(position);
			}
			if (is_inside(cc, position)) {
				this.extractArt(cc, position, CENTER_RIGHT);
				return;
			}
			cc = this.caches[CENTER_LEFT];
			if (cc.innerDirection() == 0) {
				cc.reinitFromRightBound(position);
			}
			if (is_inside(cc, position)) {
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
				if (cc2.lbound - cc1.rbound != 1) { // Проверить покрытие межкэшовых границ
					cc2.free();
					rc.free();
				}
				lc.free();
				this.caches = [ lc, cc1, cc2, rc ];
			} else if (position > cc2.rbound) {
				[ lc, cc1, cc2, rc ] = [ cc1, cc2, rc, lc ];
				cc2.reinitFromLeftBound(position);
				if (cc2.lbound - cc1.rbound != 1) { // Проверить покрытие межкэшовых границ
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
				// throw new Error("ArtsManager logic error");
			}
			queue = new Array();
			flyes.clear()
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
				target_cache: cache_index, epoch: this.epoch
			});
			if (queue.length == 1) {
				art_loader.postMessage(queue[0]);
			}
		}

		receiveArtImage(event) {
			let data = event.data;
			flyes.delete(data.id);
			// Если эпохи не совпадают, игнорировать результат
			if (data.epoch == this.epoch) {
				this.caches[data.target_cache].setArtImage(data);
			}
			queue.shift();
			if (queue.length > 0) {
				art_loader.postMessage(queue[0]);
			}
		}
	}

	class Cache {

		constructor(index) {
			this.lbound = -1;
			this.rbound = -1;
			this.reinit_side = 0;
			this.atlas = gdi.CreateImage(C_W, C_H);
			this.cells = (C_W / SIZE_ART) * (C_H / SIZE_ART);
			this.last = { x: 0, y: 0 };
			this.ids = new Map();
			this.applied = new Map(); // Позиции в плейлисте для задания загруженной обложки. Формат: id - array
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

	/*
	Подготовка для использования.
	*/
	const self = new Self();
	return self;
}
